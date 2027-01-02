//! Which commit each line of a file came from. Only GraphQL has it.

use std::collections::BTreeMap;

use api::times::Timestamp;
use kernel::{commits::CommitHash, repos::Repo};
use serde::Deserialize;
use serde_json::json;

use super::{
    GitHub,
    api::{GitHubError, commit_hash, empty_answer},
};

const BLAME: &str = "query($repository: ID!, $commit: GitObjectID!, $path: String!) {
    repository: node(id: $repository) {
        ... on Repository {
            commit: object(oid: $commit) {
                ... on Commit {
                    blame(path: $path) {
                        ranges {
                            startingLine
                            endingLine
                            commit { oid message author { name date } }
                        }
                    }
                }
            }
        }
    }
}";

#[derive(Default)]
pub(crate) struct Blame {
    /// The first and the last line, and their commit.
    pub(crate) ranges: Vec<(u32, u32, CommitHash)>,
    pub(crate) commits: BTreeMap<CommitHash, BlamedCommit>,
}

pub(crate) struct BlamedCommit {
    pub(crate) subject: String,
    pub(crate) author: Option<String>,
    pub(crate) at: Option<Timestamp>,
}

#[derive(Deserialize)]
struct BlameAnswer {
    repository: Option<RepositoryAnswer>,
}

#[derive(Deserialize)]
struct RepositoryAnswer {
    commit: Option<CommitAnswer>,
}

#[derive(Deserialize)]
struct CommitAnswer {
    blame: RangesAnswer,
}

#[derive(Deserialize)]
struct RangesAnswer {
    ranges: Vec<RangeAnswer>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RangeAnswer {
    starting_line: u32,
    ending_line: u32,
    commit: BlamedAnswer,
}

#[derive(Deserialize)]
struct BlamedAnswer {
    #[serde(deserialize_with = "commit_hash")]
    oid: CommitHash,
    message: String,
    author: Option<AuthorAnswer>,
}

#[derive(Deserialize)]
struct AuthorAnswer {
    name: Option<String>,
    date: Option<Timestamp>,
}

impl GitHub {
    pub(crate) async fn blame(
        &self,
        repo: &Repo,
        commit: &CommitHash,
        path: &str,
    ) -> Result<Blame, GitHubError> {
        let repository = self.repository(repo)?;
        let variables = json!({
            "repository": repository.id,
            "commit": commit.as_str(),
            "path": path,
        });
        let answer: BlameAnswer = repository.query(BLAME, &variables).await?;
        let found = answer.repository.and_then(|found| found.commit);
        let ranges = found.ok_or_else(empty_answer)?.blame.ranges;
        let mut blame = Blame::default();
        for RangeAnswer {
            starting_line,
            ending_line,
            commit,
        } in ranges
        {
            blame
                .ranges
                .push((starting_line, ending_line, commit.oid.clone()));
            blame.commits.insert(commit.oid.clone(), commit.into());
        }
        Ok(blame)
    }
}

impl From<BlamedAnswer> for BlamedCommit {
    fn from(commit: BlamedAnswer) -> Self {
        let subject = commit.message.lines().next().unwrap_or_default().to_owned();
        let (author, at) = commit
            .author
            .map_or((None, None), |author| (author.name, author.date));
        Self {
            subject,
            author,
            at,
        }
    }
}
