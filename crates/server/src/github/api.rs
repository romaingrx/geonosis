//! The few calls that core makes to GitHub, with only the fields that it reads.

use std::collections::BTreeSet;

use api::times::Timestamp;
use kernel::{commits::CommitHash, repos::Repo, runs::Moment};
use octocrab::{FromResponse, Octocrab, map_github_error, secrecy::SecretString};
use reqwest::{Client, redirect::Policy};
use serde::{
    Deserialize, Deserializer, Serialize,
    de::{DeserializeOwned, Error as _, IgnoredAny},
};
use serde_json::{Value, json};
use thiserror::Error;

use super::{
    SILENCE,
    rights::{Right, Rights, missing},
};
use crate::moments::moment;

const MAIN: &str = "refs/heads/main";
/// GitHub refuses a longer title.
const TITLE_LIMIT: usize = 256;

const PULL_REQUEST: &str = "query($repository: ID!, $branch: String!) {
    repository: node(id: $repository) {
        ... on Repository {
            pullRequests(headRefName: $branch, baseRefName: \"main\", states: OPEN, first: 1) {
                nodes { id mergeStateStatus }
            }
        }
    }
}";

/// The newest run of each check in each suite.
const CHECKS: &str = "query($repository: ID!, $commit: GitObjectID!, $pull: ID!) {
    repository: node(id: $repository) {
        ... on Repository {
            commit: object(oid: $commit) {
                ... on Commit {
                    checkSuites(first: 100) {
                        nodes {
                            checkRuns(first: 100, filterBy: {checkType: LATEST}) {
                                nodes { name completedAt conclusion isRequired(pullRequestId: $pull) }
                            }
                        }
                    }
                }
            }
        }
    }
}";

const MOVE: &str = "mutation($input: UpdateRefsInput!) {
    updateRefs(input: $input) { clientMutationId }
}";

#[derive(Debug, Error)]
pub enum GitHubError {
    #[error("GitHub answered {}: {message}", refusal.status())]
    Refused { refusal: Refusal, message: String },
    #[error("a call to GitHub failed: {0}")]
    Failed(#[source] Box<octocrab::Error>),
    #[error("a git call to GitHub failed: {0}")]
    Git(#[from] reqwest::Error),
    #[error("GitHub gave no clear answer: {0}")]
    Unclear(String),
    #[error("the app cannot reach {}: {cause}", repo.as_str())]
    Unreachable {
        repo: Repo,
        #[source]
        cause: Box<Self>,
    },
    #[error("the app needs the right `{right}`. Add it at {page}")]
    AppLacks { right: Right, page: String },
    #[error("nobody accepted that the app has the right `{right}`. Accept it at {page}")]
    NotAccepted { right: Right, page: String },
    #[error("GitHub does not know the person `{0}`")]
    UnknownPerson(String),
    #[error("core is not connected to any repo")]
    NoRepo,
    #[error("core is not connected to {}", .0.as_str())]
    NotConnected(Repo),
}

impl From<octocrab::Error> for GitHubError {
    fn from(error: octocrab::Error) -> Self {
        if let octocrab::Error::GitHub { source, .. } = error {
            Self::Refused {
                refusal: Refusal::of(source.status_code.as_u16()),
                message: source.message,
            }
        } else {
            Self::Failed(Box::new(error))
        }
    }
}

impl GitHubError {
    pub(super) fn is(&self, wanted: Refusal) -> bool {
        matches!(self, Self::Refused { refusal, .. } if *refusal == wanted)
    }

    pub(crate) fn is_lasting(&self) -> bool {
        let Self::Refused { refusal, message } = self else {
            return false;
        };
        match refusal {
            Refusal::NotFound | Refusal::Conflict | Refusal::Invalid | Refusal::Other(413) => true,
            // GitHub also answers this when core asked too often.
            Refusal::Other(403) => !message.contains("rate limit"),
            Refusal::Other(_) => false,
        }
    }
}

/// Why GitHub did not do it, by the status of its answer.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refusal {
    /// It does not exist, or the app may not know that it does.
    NotFound,
    Conflict,
    /// It would break a rule, or it exists already.
    Invalid,
    Other(u16),
}

impl Refusal {
    pub(super) const fn of(status: u16) -> Self {
        match status {
            404 => Self::NotFound,
            409 => Self::Conflict,
            422 => Self::Invalid,
            other => Self::Other(other),
        }
    }

    const fn status(self) -> u16 {
        match self {
            Self::NotFound => 404,
            Self::Conflict => 409,
            Self::Invalid => 422,
            Self::Other(status) => status,
        }
    }
}

/// One repo, with the rights of the app in it.
#[derive(Clone, Debug)]
pub(super) struct Repository {
    client: Octocrab,
    /// Unlike the other client, it can wait long for GitHub to take a push.
    pub(super) git: Client,
    pub(super) clone_url: String,
    repo: Repo,
    /// How GraphQL calls it.
    pub(super) id: String,
    /// The app itself.
    committer: Signature,
}

/// The hash of the files of a commit.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(transparent)]
pub(super) struct TreeHash(String);

#[derive(Clone, Debug, Deserialize, Serialize)]
pub(crate) struct Signature {
    pub(super) name: String,
    pub(super) email: String,
}

#[derive(Clone, Debug, Deserialize)]
pub(crate) struct CommitWords {
    pub(crate) message: String,
    pub(crate) author: Signature,
}

pub(super) struct Commit {
    pub(super) tree: TreeHash,
    pub(super) parents: Vec<CommitHash>,
    pub(super) words: CommitWords,
}

impl Commit {
    pub(super) fn subject(&self) -> &str {
        self.words.message.lines().next().unwrap_or_default()
    }
}

pub(super) enum Merged {
    Fits(TreeHash),
    Conflict,
}

pub(super) enum Moved {
    Done,
    Refused,
}

#[derive(Deserialize)]
pub(super) struct User {
    pub(super) id: u64,
    login: String,
    name: Option<String>,
}

impl User {
    async fn with_login(client: &Octocrab, login: &str) -> Result<Self, GitHubError> {
        Ok(client.get(format!("/users/{login}"), None::<&()>).await?)
    }

    /// With the address that GitHub gives to each account, so that no other one gets public.
    pub(super) fn signature(self) -> Signature {
        let Self { id, login, name } = self;
        Signature {
            email: format!("{id}+{login}@users.noreply.github.com"),
            name: name.unwrap_or(login),
        }
    }
}

#[derive(Deserialize)]
struct HashAnswer {
    #[serde(deserialize_with = "commit_hash")]
    sha: CommitHash,
}

pub(super) fn commit_hash<'de, D: Deserializer<'de>>(from: D) -> Result<CommitHash, D::Error> {
    CommitHash::parse(&String::deserialize(from)?).map_err(D::Error::custom)
}

#[derive(Deserialize)]
struct CommitAnswer {
    tree: TreeAnswer,
    parents: Vec<HashAnswer>,
    #[serde(flatten)]
    words: CommitWords,
}

#[derive(Deserialize)]
struct TreeAnswer {
    sha: TreeHash,
}

#[derive(Deserialize)]
struct RefAnswer {
    #[serde(rename = "ref")]
    name: String,
    object: HashAnswer,
}

#[derive(Deserialize)]
struct MergeAnswer {
    commit: MergedCommit,
}

#[derive(Deserialize)]
struct MergedCommit {
    tree: TreeAnswer,
}

/// A rule that is not about checks has no list of them.
#[derive(Deserialize)]
struct RuleAnswer {
    parameters: Option<RuleParameters>,
}

#[derive(Deserialize)]
struct RuleParameters {
    #[serde(default)]
    required_status_checks: Vec<IgnoredAny>,
}

#[derive(Deserialize)]
struct BranchAnswer {
    protection: Option<ProtectionAnswer>,
}

/// The older way to set the rules of a branch.
#[derive(Deserialize)]
struct ProtectionAnswer {
    required_status_checks: Option<ProtectedChecks>,
}

#[derive(Deserialize)]
struct ProtectedChecks {
    enforcement_level: Enforcement,
    contexts: Vec<IgnoredAny>,
}

#[derive(Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
enum Enforcement {
    Off,
    #[serde(other)]
    On,
}

#[derive(Deserialize)]
struct CompareAnswer {
    status: Position,
}

/// Where the second commit is, seen from the first one.
#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Position {
    Ahead,
    Behind,
    Diverged,
    Identical,
}

/// Whether the rules of main let GitHub merge a pull request.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub(super) enum PullRequestState {
    Blocked,
    #[serde(other)]
    Other,
}

#[derive(Deserialize)]
struct PullRequestsAnswer {
    repository: Option<RepositoryPullRequests>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RepositoryPullRequests {
    pull_requests: PullRequestNodes,
}

#[derive(Deserialize)]
struct PullRequestNodes {
    nodes: Vec<PullRequest>,
}

#[derive(Deserialize)]
pub(super) struct PullRequest {
    id: String,
    #[serde(rename = "mergeStateStatus")]
    pub(super) state: PullRequestState,
}

#[derive(Deserialize)]
struct ChecksAnswer {
    repository: Option<RepositoryCommit>,
}

#[derive(Deserialize)]
struct RepositoryCommit {
    commit: Option<CheckedCommit>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CheckedCommit {
    check_suites: CheckSuiteNodes,
}

#[derive(Deserialize)]
struct CheckSuiteNodes {
    nodes: Vec<CheckSuite>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CheckSuite {
    check_runs: CheckRunNodes,
}

#[derive(Deserialize)]
struct CheckRunNodes {
    nodes: Vec<CheckRun>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CheckRun {
    name: String,
    /// None while it runs.
    completed_at: Option<Timestamp>,
    /// None while it runs.
    conclusion: Option<Conclusion>,
    is_required: bool,
}

/// A check that was cancelled or waits for a person can still pass.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
enum Conclusion {
    Failure,
    TimedOut,
    StartupFailure,
    #[serde(other)]
    Other,
}

impl CheckRun {
    fn has_failed(&self) -> bool {
        self.conclusion
            .is_some_and(|conclusion| conclusion != Conclusion::Other)
    }

    fn is_from(&self, since: Moment) -> bool {
        self.completed_at
            .is_none_or(|completed| moment(completed.0).is_ok_and(|completed| completed >= since))
    }
}

#[derive(Deserialize)]
struct GraphAnswer<T> {
    data: Option<T>,
    #[serde(default)]
    errors: Vec<GraphError>,
}

#[derive(Deserialize)]
struct MoveData {
    #[serde(rename = "updateRefs")]
    moved: Option<Value>,
}

#[derive(Deserialize)]
struct GraphError {
    #[serde(rename = "type")]
    kind: Option<String>,
    message: String,
}

pub(super) fn empty_answer() -> GitHubError {
    GitHubError::Unclear("the answer is empty".to_owned())
}

impl Repository {
    /// Finds the installation of the app that reaches this repo.
    pub(super) async fn connect(
        app: &Octocrab,
        bot: &str,
        repo: &Repo,
    ) -> Result<Self, GitHubError> {
        #[derive(Deserialize)]
        struct InstallationAnswer {
            id: u64,
            html_url: String,
            permissions: Rights,
        }
        #[derive(Deserialize)]
        struct RepositoryAnswer {
            node_id: String,
            clone_url: String,
        }
        let path = format!("/repos/{}", repo.as_str());
        let installation: InstallationAnswer =
            app.get(format!("{path}/installation"), None::<&()>).await?;
        if let Some(right) = missing(&installation.permissions) {
            let page = installation.html_url;
            return Err(GitHubError::NotAccepted { right, page });
        }
        let client = app.installation(installation.id.into())?;
        let RepositoryAnswer { node_id, clone_url } = client.get(path, None::<&()>).await?;
        let committer = User::with_login(&client, bot).await?.signature();
        Ok(Self {
            client,
            git: Client::builder()
                .connect_timeout(SILENCE)
                // Another address must not get the token.
                .redirect(Policy::none())
                .build()?,
            clone_url,
            repo: repo.clone(),
            id: node_id,
            committer,
        })
    }

    pub(super) async fn user_with_login(&self, login: &str) -> Result<User, GitHubError> {
        User::with_login(&self.client, login).await
    }

    pub(super) async fn user_with_id(&self, id: &str) -> Result<User, GitHubError> {
        Ok(self.client.get(format!("/user/{id}"), None::<&()>).await?)
    }

    pub(super) async fn token(&self) -> Result<SecretString, GitHubError> {
        Ok(self.client.installation_token().await?)
    }

    pub(super) async fn main_commit(&self) -> Result<CommitHash, GitHubError> {
        let main: RefAnswer = self.get("git/ref/heads/main").await?;
        Ok(main.object.sha)
    }

    pub(super) fn name(&self) -> &str {
        self.repo.as_str()
    }

    pub(super) async fn main_requires_a_check(&self) -> Result<bool, GitHubError> {
        let rules: Vec<RuleAnswer> = self.get("rules/branches/main?per_page=100").await?;
        let has_checks = |rule: RuleAnswer| {
            let parameters = rule.parameters;
            parameters.is_some_and(|parameters| !parameters.required_status_checks.is_empty())
        };
        if rules.into_iter().any(has_checks) {
            return Ok(true);
        }
        let branch: BranchAnswer = self.get("branches/main").await?;
        let checks = branch
            .protection
            .and_then(|protection| protection.required_status_checks);
        Ok(checks.is_some_and(|checks| {
            checks.enforcement_level != Enforcement::Off && !checks.contexts.is_empty()
        }))
    }

    /// Whether this commit is on main, or under it.
    pub(super) async fn main_contains(&self, commit: &CommitHash) -> Result<bool, GitHubError> {
        self.contains("main", commit).await
    }

    /// Whether this commit is the head, or under it. The head is a branch or a commit.
    pub(super) async fn contains(
        &self,
        head: &str,
        commit: &CommitHash,
    ) -> Result<bool, GitHubError> {
        match self.compare::<CompareAnswer>(commit, head).await {
            Ok(found) => Ok(match found.status {
                Position::Ahead | Position::Identical => true,
                Position::Behind | Position::Diverged => false,
            }),
            // The repo does not have this commit at all.
            Err(error) if error.is(Refusal::NotFound) => Ok(false),
            Err(error) => Err(error),
        }
    }

    /// From the first commit that both have in their past to the head.
    pub(super) async fn compare<T: DeserializeOwned + FromResponse>(
        &self,
        base: &CommitHash,
        head: &str,
    ) -> Result<T, GitHubError> {
        // The commits come in pages, but every file is on the first one.
        let path = format!("compare/{}...{head}?per_page=1", base.as_str());
        self.get(&path).await
    }

    /// All refs that start with this. Unlike a search for one ref, it fails when the app cannot
    /// see the repo any more.
    pub(super) async fn refs_starting_with(
        &self,
        start: &str,
    ) -> Result<Vec<(String, CommitHash)>, GitHubError> {
        let found: Vec<RefAnswer> = self.get(&format!("git/matching-refs/{start}")).await?;
        Ok(found
            .into_iter()
            .map(|found| (found.name, found.object.sha))
            .collect())
    }

    /// Fails when it exists already.
    pub(super) async fn create_ref(
        &self,
        name: &str,
        commit: &CommitHash,
    ) -> Result<(), GitHubError> {
        let new = json!({"ref": name, "sha": commit.as_str()});
        self.post::<RefAnswer>("git/refs", &new).await?;
        Ok(())
    }

    /// Creates the branch or moves it, wherever it was.
    pub(super) async fn set_branch(
        &self,
        branch: &str,
        commit: &CommitHash,
    ) -> Result<(), GitHubError> {
        let name = format!("heads/{branch}");
        if self.refs_starting_with(&name).await?.is_empty() {
            return self.create_ref(&format!("refs/{name}"), commit).await;
        }
        let moved = json!({"sha": commit.as_str(), "force": true});
        let path = self.path(&format!("git/refs/{name}"));
        self.client
            .patch::<RefAnswer, _, _>(path, Some(&moved))
            .await?;
        Ok(())
    }

    pub(super) async fn delete_branch(&self, branch: &str) -> Result<(), GitHubError> {
        let path = self.path(&format!("git/refs/heads/{branch}"));
        // The answer is empty, and `delete` would read it as JSON.
        let answer = self.client._delete(path, None::<&()>).await?;
        map_github_error(answer).await?;
        Ok(())
    }

    pub(super) async fn commit(&self, commit: &CommitHash) -> Result<Commit, GitHubError> {
        let found: CommitAnswer = self
            .get(&format!("git/commits/{}", commit.as_str()))
            .await?;
        Ok(Commit {
            tree: found.tree.sha,
            parents: found.parents.into_iter().map(|one| one.sha).collect(),
            words: found.words,
        })
    }

    pub(super) async fn create_commit(
        &self,
        words: &CommitWords,
        tree: &TreeHash,
        parents: &[&CommitHash],
    ) -> Result<CommitHash, GitHubError> {
        let parents: Vec<_> = parents.iter().map(|parent| parent.as_str()).collect();
        let new = json!({
            "message": words.message,
            "author": words.author,
            // GitHub would take the author.
            "committer": self.committer,
            "tree": tree,
            "parents": parents,
        });
        let created: HashAnswer = self.post("git/commits", &new).await?;
        Ok(created.sha)
    }

    pub(super) async fn merge(
        &self,
        branch: &str,
        commit: &CommitHash,
    ) -> Result<Merged, GitHubError> {
        let new = json!({"base": branch, "head": commit.as_str()});
        match self.post::<MergeAnswer>("merges", &new).await {
            Ok(merged) => Ok(Merged::Fits(merged.commit.tree.sha)),
            Err(error) if error.is(Refusal::Conflict) => Ok(Merged::Conflict),
            Err(error) => Err(error),
        }
    }

    /// None when no pull request from this branch to main is open.
    pub(super) async fn pull_request(
        &self,
        branch: &str,
    ) -> Result<Option<PullRequest>, GitHubError> {
        let variables = json!({"repository": self.id, "branch": branch});
        let answer: PullRequestsAnswer = self.query(PULL_REQUEST, &variables).await?;
        let pulls = answer.repository.ok_or_else(empty_answer)?.pull_requests;
        Ok(pulls.nodes.into_iter().next())
    }

    /// The names of the checks of this commit that failed since then, of those that the pull
    /// request needs.
    pub(super) async fn failed_checks(
        &self,
        pull: &PullRequest,
        commit: &CommitHash,
        since: Moment,
    ) -> Result<BTreeSet<String>, GitHubError> {
        let variables = json!({
            "repository": self.id,
            "commit": commit.as_str(),
            "pull": pull.id,
        });
        let answer: ChecksAnswer = self.query(CHECKS, &variables).await?;
        let checked = answer.repository.and_then(|repository| repository.commit);
        let suites = checked.ok_or_else(empty_answer)?.check_suites.nodes;
        Ok(suites
            .into_iter()
            .flat_map(|suite| suite.check_runs.nodes)
            .filter(|run| run.is_required && run.has_failed() && run.is_from(since))
            .map(|run| run.name)
            .collect())
    }

    /// Goes on without one when GitHub refuses it, because there is one already or nothing to
    /// show. If main needs one to move, GitHub says so then.
    pub(super) async fn open_pull_request(
        &self,
        branch: &str,
        title: &str,
    ) -> Result<(), GitHubError> {
        let title: String = title.chars().take(TITLE_LIMIT).collect();
        let new = json!({"title": title, "head": branch, "base": "main"});
        match self.post::<Value>("pulls", &new).await {
            Ok(_) => Ok(()),
            Err(error) if error.is(Refusal::Invalid) => Ok(()),
            Err(error) => Err(error),
        }
    }

    /// GitHub moves main only when it is still at `from`. The REST API cannot ask for that.
    pub(super) async fn move_main(
        &self,
        from: &CommitHash,
        to: &CommitHash,
    ) -> Result<Moved, GitHubError> {
        let update = json!({
            "name": MAIN,
            "beforeOid": from.as_str(),
            "afterOid": to.as_str(),
            "force": false,
        });
        let input = json!({"repositoryId": self.id, "refUpdates": [update]});
        let answer: GraphAnswer<MoveData> = self.graph(MOVE, &json!({"input": input})).await?;
        if let Some(GraphError { kind, message }) = answer.errors.into_iter().next() {
            return match kind.as_deref() {
                // It says nothing about the landing itself.
                None | Some("RATE_LIMIT" | "RATE_LIMITED") => Err(GitHubError::Unclear(message)),
                // GitHub does not list its types. A person sees a refusal, but an error that
                // stays would block the repo for good.
                Some(_) => Ok(Moved::Refused),
            };
        }
        match answer.data.and_then(|data| data.moved) {
            Some(_) => Ok(Moved::Done),
            None => Err(empty_answer()),
        }
    }

    pub(super) async fn query<T: DeserializeOwned>(
        &self,
        query: &str,
        variables: &Value,
    ) -> Result<T, GitHubError> {
        let answer: GraphAnswer<T> = self.graph(query, variables).await?;
        if let Some(error) = answer.errors.into_iter().next() {
            return Err(GitHubError::Unclear(error.message));
        }
        answer.data.ok_or_else(empty_answer)
    }

    async fn graph<T: DeserializeOwned>(
        &self,
        query: &str,
        variables: &Value,
    ) -> Result<GraphAnswer<T>, GitHubError> {
        let sent = json!({"query": query, "variables": variables});
        Ok(self.client.post("/graphql", Some(&sent)).await?)
    }

    fn path(&self, path: &str) -> String {
        format!("/repos/{}/{path}", self.repo.as_str())
    }

    async fn get<T: DeserializeOwned + FromResponse>(&self, path: &str) -> Result<T, GitHubError> {
        Ok(self.client.get(self.path(path), None::<&()>).await?)
    }

    async fn post<T: DeserializeOwned + FromResponse>(
        &self,
        path: &str,
        body: &(impl Serialize + Sync),
    ) -> Result<T, GitHubError> {
        Ok(self.client.post(self.path(path), Some(body)).await?)
    }
}
