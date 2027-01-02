//! From a line of code to the issue, the run and the people behind it.

use std::collections::BTreeMap;

use api::{
    code::FileChange,
    origins::{LineOrigins, MergeApproval, Origin, OriginCommit, OriginIssue, OriginRange},
    times::Timestamp,
};
use kernel::{
    commits::CommitHash,
    ids::DecisionId,
    repos::{Difference, Repo},
    runs::{Landed, landed_as},
};
use tokio::time::timeout;

use super::{
    Issue, Issues,
    code::{CodeError, LIMIT, Merge},
    service::IssueError,
    store,
};
use crate::{
    decisions::{self, MergeYes},
    github::{Blame, GitHub},
    keys::Key as _,
    numbers::IssueNumber,
    runs, wire,
};

impl Issues {
    /// The question names the commits and the change names the files, so nobody can ask for others.
    pub(super) async fn origins(
        &self,
        number: IssueNumber,
        merge: DecisionId,
        part: u32,
        path: &str,
        github: &GitHub,
    ) -> Result<LineOrigins, CodeError> {
        let merge = self.merge(number, merge).await?;
        let part = (1..).zip(&merge.parts).find(|(number, _)| *number == part);
        let (_, (part, _)) = part.ok_or(CodeError::NoFile)?;
        let blame = timeout(LIMIT, blame(github, part, path)).await??;
        let others = blame.commits.keys().filter(|commit| !merge.made(commit));
        let mut origins = self.landed(&part.repo, &others.collect::<Vec<_>>()).await?;

        let ranges = blame
            .ranges
            .iter()
            .map(|(first, last, commit)| OriginRange {
                first: *first,
                last: *last,
                commit: wire::commit_hash(commit),
            });
        let commits = blame.commits.iter().map(|(commit, words)| OriginCommit {
            commit: wire::commit_hash(commit),
            subject: words.subject.clone(),
            author: words.author.clone(),
            at: words.at,
            origin: if merge.made(commit) {
                Origin::ThisChange
            } else {
                origins.remove(commit).unwrap_or(Origin::Commit)
            },
        });
        Ok(LineOrigins {
            base: wire::commit_hash(&part.base),
            ranges: ranges.collect(),
            commits: commits.collect(),
        })
    }

    /// Leaves out a commit that no issue made, or only one that the person cannot see.
    async fn landed(
        &self,
        repo: &Repo,
        commits: &[&CommitHash],
    ) -> Result<BTreeMap<CommitHash, Origin>, IssueError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        let hashes: Vec<_> = commits.iter().map(|commit| commit.as_str()).collect();
        let issues = store::that_landed(&mut *db, reader, repo, &hashes).await?;
        let ids: Vec<_> = issues.iter().map(|issue| issue.id).collect();
        let runs = runs::of_issues(&mut *db, &ids).await?;
        let approvals = decisions::merge_approvals(&mut *db, &ids).await?;

        let mut origins = BTreeMap::new();
        for issue in &issues {
            let runs = runs.get(&issue.id).map_or(&[][..], Vec::as_slice);
            for commit in commits {
                if let Some(landed) = landed_as(runs, repo, commit) {
                    let origin = origin(issue, &landed, &approvals);
                    origins.insert((*commit).clone(), origin);
                }
            }
        }
        Ok(origins)
    }
}

impl Merge {
    /// Whether this is the commit of one of its parts, as it was built or as it landed.
    fn made(&self, commit: &CommitHash) -> bool {
        let built = self.built.parts.iter().map(|part| &part.commit);
        let landed = self.parts.iter().map(|(part, _)| &part.head);
        built.chain(landed).any(|made| made == commit)
    }
}

/// A new file has no older lines.
async fn blame(github: &GitHub, part: &Difference, path: &str) -> Result<Blame, CodeError> {
    let read = github.files(part).await?;
    let file = read.files.into_iter().find(|file| file.path == path);
    let before = match file.ok_or(CodeError::NoFile)?.change {
        FileChange::Added => return Ok(Blame::default()),
        FileChange::Modified | FileChange::Removed => path.to_owned(),
        FileChange::Renamed { from } => from,
    };
    Ok(github.blame(&part.repo, &part.base, &before).await?)
}

fn origin(issue: &Issue, landed: &Landed<'_>, approvals: &[MergeYes]) -> Origin {
    let about = OriginIssue {
        number: issue.number.get(),
        title: issue.title.as_str().to_owned(),
        goal: issue.goal.map(|goal| goal.get()),
    };
    match landed {
        Landed::Revert => Origin::Reverted { issue: about },
        Landed::Change {
            build,
            change,
            builds,
        } => {
            let version = change.version();
            let approvals = approvals
                .iter()
                .filter(|yes| yes.issue == issue.id && yes.version == version);
            Origin::Landed {
                issue: about,
                build: build.id.uuid(),
                builds: u32::try_from(*builds).unwrap_or(u32::MAX),
                approvals: approvals
                    .map(|yes| MergeApproval {
                        person: yes.person.as_str().to_owned(),
                        at: Timestamp(yes.at),
                    })
                    .collect(),
            }
        }
    }
}
