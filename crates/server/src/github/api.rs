//! The few calls that core makes to GitHub, with only the fields that it reads.

use kernel::{commits::CommitHash, repos::Repo};
use octocrab::{FromResponse, Octocrab, map_github_error, secrecy::SecretString};
use reqwest::{Client, redirect::Policy};
use serde::{
    Deserialize, Deserializer, Serialize,
    de::{DeserializeOwned, Error as _},
};
use serde_json::{Value, json};
use thiserror::Error;
use tokio::task::{JoinError, JoinSet};

use super::SILENCE;

/// GitHub refuses many calls at once.
const COPIES_AT_ONCE: usize = 8;
const MAIN: &str = "refs/heads/main";
/// GitHub refuses a longer title.
const TITLE_LIMIT: usize = 256;

const PULL_REQUEST_STATE: &str = "query($repository: ID!, $branch: String!) {
    repository: node(id: $repository) {
        ... on Repository {
            pullRequests(headRefName: $branch, baseRefName: \"main\", states: OPEN, first: 1) {
                nodes { mergeStateStatus }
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
    #[error("GitHub could not say if main moved: {0}")]
    Unclear(String),
    #[error("a commit has more files than GitHub shows")]
    TooManyFiles,
    #[error("a copy of a file was stopped: {0}")]
    Copy(#[from] JoinError),
    #[error("the app cannot reach {}: {cause}", repo.as_str())]
    Unreachable {
        repo: Repo,
        #[source]
        cause: Box<Self>,
    },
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
    fn is(&self, wanted: Refusal) -> bool {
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
    id: String,
}

/// The hash of the files of a commit.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(transparent)]
pub(super) struct TreeHash(String);

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
pub(super) struct File {
    path: String,
    mode: String,
    #[serde(rename = "type")]
    kind: String,
    sha: String,
}

pub(super) struct Commit {
    pub(super) tree: TreeHash,
    pub(super) parents: Vec<CommitHash>,
    pub(super) message: String,
}

impl Commit {
    pub(super) fn subject(&self) -> &str {
        self.message.lines().next().unwrap_or_default()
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
struct HashAnswer {
    #[serde(deserialize_with = "commit_hash")]
    sha: CommitHash,
}

fn commit_hash<'de, D: Deserializer<'de>>(from: D) -> Result<CommitHash, D::Error> {
    CommitHash::parse(&String::deserialize(from)?).map_err(D::Error::custom)
}

#[derive(Deserialize)]
struct CommitAnswer {
    tree: TreeAnswer,
    parents: Vec<HashAnswer>,
    message: String,
}

#[derive(Deserialize)]
struct TreeAnswer {
    sha: TreeHash,
}

#[derive(Deserialize)]
struct FilesAnswer {
    tree: Vec<File>,
    truncated: bool,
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

#[derive(Deserialize, Serialize)]
struct Blob {
    content: String,
    encoding: String,
}

#[derive(Deserialize)]
struct BlobAnswer {
    sha: String,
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
    nodes: Vec<PullRequestNode>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PullRequestNode {
    merge_state_status: PullRequestState,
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

fn empty_answer() -> GitHubError {
    GitHubError::Unclear("the answer is empty".to_owned())
}

impl Repository {
    /// Finds the installation of the app that reaches this repo.
    pub(super) async fn connect(app: &Octocrab, repo: &Repo) -> Result<Self, GitHubError> {
        #[derive(Deserialize)]
        struct InstallationAnswer {
            id: u64,
        }
        #[derive(Deserialize)]
        struct RepositoryAnswer {
            node_id: String,
            clone_url: String,
        }
        let path = format!("/repos/{}", repo.as_str());
        let installation: InstallationAnswer =
            app.get(format!("{path}/installation"), None::<&()>).await?;
        let client = app.installation(installation.id.into())?;
        let RepositoryAnswer { node_id, clone_url } = client.get(path, None::<&()>).await?;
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
        })
    }

    pub(super) async fn token(&self) -> Result<SecretString, GitHubError> {
        Ok(self.client.installation_token().await?)
    }

    pub(super) async fn main_commit(&self) -> Result<CommitHash, GitHubError> {
        let main: RefAnswer = self.get("git/ref/heads/main").await?;
        Ok(main.object.sha)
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
        let path = format!("compare/{}...{head}?per_page=1", commit.as_str());
        match self.get::<CompareAnswer>(&path).await {
            Ok(found) => Ok(match found.status {
                Position::Ahead | Position::Identical => true,
                Position::Behind | Position::Diverged => false,
            }),
            // The repo does not have this commit at all.
            Err(error) if error.is(Refusal::NotFound) => Ok(false),
            Err(error) => Err(error),
        }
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
            parents: found.parents.into_iter().map(|parent| parent.sha).collect(),
            message: found.message,
        })
    }

    pub(super) async fn create_commit(
        &self,
        message: &str,
        tree: &TreeHash,
        parents: &[&CommitHash],
    ) -> Result<CommitHash, GitHubError> {
        let parents: Vec<_> = parents.iter().map(|parent| parent.as_str()).collect();
        let new = json!({"message": message, "tree": tree, "parents": parents});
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

    pub(super) async fn files(&self, tree: &TreeHash) -> Result<Vec<File>, GitHubError> {
        let found: FilesAnswer = self
            .get(&format!("git/trees/{}?recursive=1", tree.0))
            .await?;
        if found.truncated {
            return Err(GitHubError::TooManyFiles);
        }
        Ok(found
            .tree
            .into_iter()
            .filter(|file| file.kind == "blob")
            .collect())
    }

    /// Gives the content of these files to another repo, for this folder of it.
    pub(super) async fn copy_files(
        &self,
        files: Vec<File>,
        to: &Self,
        folder: &str,
    ) -> Result<Vec<File>, GitHubError> {
        let mut done = Vec::new();
        // One after the other, many files would take longer than core waits.
        for some in files.chunks(COPIES_AT_ONCE) {
            let mut copies = JoinSet::new();
            for file in some.iter().cloned() {
                let (from, to) = (self.clone(), to.clone());
                let path = format!("{folder}/{}", file.path);
                copies.spawn(async move {
                    let blob: Blob = from.get(&format!("git/blobs/{}", file.sha)).await?;
                    let BlobAnswer { sha } = to.post("git/blobs", &blob).await?;
                    Ok::<_, GitHubError>(File { path, sha, ..file })
                });
            }
            while let Some(copy) = copies.join_next().await {
                done.push(copy??);
            }
        }
        Ok(done)
    }

    pub(super) async fn create_tree(
        &self,
        base: &TreeHash,
        files: &[File],
    ) -> Result<TreeHash, GitHubError> {
        let new = json!({"base_tree": base, "tree": files});
        let created: TreeAnswer = self.post("git/trees", &new).await?;
        Ok(created.sha)
    }

    /// None when no pull request from this branch to main is open.
    pub(super) async fn pull_request_state(
        &self,
        branch: &str,
    ) -> Result<Option<PullRequestState>, GitHubError> {
        let variables = json!({"repository": self.id, "branch": branch});
        let answer: GraphAnswer<PullRequestsAnswer> =
            self.graph(PULL_REQUEST_STATE, &variables).await?;
        if let Some(error) = answer.errors.into_iter().next() {
            return Err(GitHubError::Unclear(error.message));
        }
        let repository = answer.data.and_then(|data| data.repository);
        let pulls = repository.ok_or_else(empty_answer)?.pull_requests;
        Ok(pulls.nodes.first().map(|pull| pull.merge_state_status))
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
