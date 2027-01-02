use serde::{Deserialize, Serialize};
use thiserror::Error;

use super::{Program, RepoName};

/// How a product shows that a change is right.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(try_from = "SavedProof", into = "SavedProof")]
pub enum Proof {
    HiddenChecks(HiddenChecks),
    /// The code host runs the checks that main requires.
    RepoChecks,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct HiddenChecks {
    /// Private.
    pub checks_repo: RepoName,
    pub program: Program,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum ProofKind {
    #[default]
    HiddenChecks,
    RepoChecks,
}

/// A version from before there was a choice has no `proof`, and then needs the rest.
#[derive(Deserialize, Serialize)]
pub(crate) struct SavedProof {
    #[serde(default)]
    pub(crate) proof: ProofKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) checks_repo: Option<RepoName>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) program: Option<Program>,
}

#[derive(Clone, Copy, Debug, Error)]
pub(crate) enum InvalidProof {
    #[error(
        "hidden checks need a `checks_repo` and a whole `program`, or write `proof = \"repo-checks\"`"
    )]
    Partial,
    #[error("`proof = \"repo-checks\"` goes without a `checks_repo` and a `program`")]
    Both,
    #[error("hidden checks need a `checker`, in the workflow or under `agents`")]
    NoChecker,
    #[error("`proof = \"repo-checks\"` goes without a `checker`")]
    UselessChecker,
}

impl Proof {
    pub(crate) const fn kind(&self) -> ProofKind {
        match self {
            Self::HiddenChecks(_) => ProofKind::HiddenChecks,
            Self::RepoChecks => ProofKind::RepoChecks,
        }
    }

    #[must_use]
    pub fn hidden_checks(self) -> Option<HiddenChecks> {
        match self {
            Self::HiddenChecks(hidden) => Some(hidden),
            Self::RepoChecks => None,
        }
    }
}

impl TryFrom<SavedProof> for Proof {
    type Error = InvalidProof;

    fn try_from(saved: SavedProof) -> Result<Self, InvalidProof> {
        match (saved.proof, saved.checks_repo, saved.program) {
            (ProofKind::HiddenChecks, Some(checks_repo), Some(program)) => {
                Ok(Self::HiddenChecks(HiddenChecks {
                    checks_repo,
                    program,
                }))
            }
            (ProofKind::HiddenChecks, _, _) => Err(InvalidProof::Partial),
            (ProofKind::RepoChecks, None, None) => Ok(Self::RepoChecks),
            (ProofKind::RepoChecks, _, _) => Err(InvalidProof::Both),
        }
    }
}

impl From<Proof> for SavedProof {
    fn from(proof: Proof) -> Self {
        let kind = proof.kind();
        let (checks_repo, program) = proof
            .hidden_checks()
            .map(|hidden| (hidden.checks_repo, hidden.program))
            .unzip();
        Self {
            proof: kind,
            checks_repo,
            program,
        }
    }
}
