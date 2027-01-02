//! How a product is set up: its settings, and the agents of its workflow. Each version stays
//! as it was saved, so that an issue can keep its own. Nothing here knows of files.

mod check;
mod proof;
mod service;
mod store;

use api::checks::FilePath;
use kernel::{
    products::ProductName,
    repos::{InvalidRepo, Repo},
    runs::Role,
};
use serde::{Deserialize, Serialize};
use sqlx::PgConnection;

pub(crate) use self::{
    check::{InvalidSetup, Owner},
    proof::{InvalidProof, ProofKind, SavedProof},
    store::{at, has_older_issues, left_checks, newest},
};
pub use self::{
    proof::{HiddenChecks, Proof},
    service::save,
};
use crate::{
    documents::{Version, VersionNumber},
    history::{FromTo, Message, Subject},
    people::{InvalidLogin, Login},
};

/// No version is ever rewritten, so its shape can only grow.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(try_from = "SavedSetup")]
pub struct Setup {
    /// The name of the workflow that its agents come from.
    pub workflow: String,
    pub agents: Agents,
    pub settings: Settings,
}

/// Its agents can still be the wrong ones for its proof.
#[derive(Deserialize)]
pub(crate) struct SavedSetup {
    pub(crate) workflow: String,
    pub(crate) agents: Agents,
    pub(crate) settings: Settings,
}

impl TryFrom<SavedSetup> for Setup {
    type Error = InvalidProof;

    fn try_from(saved: SavedSetup) -> Result<Self, InvalidProof> {
        let SavedSetup {
            workflow,
            agents,
            settings,
        } = saved;
        match (&settings.proof, &agents.checker) {
            (Proof::HiddenChecks(_), Some(_)) | (Proof::RepoChecks, None) => Ok(Self {
                workflow,
                agents,
                settings,
            }),
            (Proof::HiddenChecks(_), None) => Err(InvalidProof::NoChecker),
            (Proof::RepoChecks, Some(_)) => Err(InvalidProof::UselessChecker),
        }
    }
}

/// What does the work of a role. See decision 0006.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
pub struct Agent {
    pub harness: String,
    pub provider: String,
    pub model: String,
    /// None leaves it to the harness.
    pub effort: Option<String>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
pub struct NamedAgent {
    pub name: String,
    #[serde(flatten)]
    pub agent: Agent,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
pub struct Agents {
    pub planner: NamedAgent,
    /// Only for a product with hidden checks.
    pub checker: Option<NamedAgent>,
    pub builder: NamedAgent,
    pub reviewer: NamedAgent,
}

impl Agents {
    #[must_use]
    pub const fn of(&self, role: Role) -> Option<&NamedAgent> {
        match role {
            Role::Planner => Some(&self.planner),
            Role::Checker => self.checker.as_ref(),
            Role::Builder => Some(&self.builder),
            Role::Reviewer => Some(&self.reviewer),
        }
    }
}

/// See [`Product`](crate::products::Product).
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
pub struct Settings {
    pub owner: OwnerName,
    pub repos: Vec<RepoName>,
    #[serde(flatten)]
    pub proof: Proof,
    pub image: String,
    pub live_address: Option<String>,
}

/// What a user of the product runs, and what the hidden checks try.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
pub struct Program {
    /// For `sh` in the folder of the code.
    pub build: String,
    /// Where the build leaves it, seen from the same folder.
    pub path: FilePath,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(try_from = "String", into = "String")]
pub struct RepoName(pub Repo);

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(try_from = "String", into = "String")]
pub struct OwnerName(pub Login);

impl TryFrom<String> for RepoName {
    type Error = InvalidRepo;

    fn try_from(text: String) -> Result<Self, InvalidRepo> {
        Repo::parse(&text).map(Self)
    }
}

impl From<RepoName> for String {
    fn from(name: RepoName) -> Self {
        name.0.as_str().to_owned()
    }
}

impl TryFrom<String> for OwnerName {
    type Error = InvalidLogin;

    fn try_from(text: String) -> Result<Self, InvalidLogin> {
        Login::parse(&text).map(Self)
    }
}

impl From<OwnerName> for String {
    fn from(name: OwnerName) -> Self {
        name.0.as_str().to_owned()
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum SetupFact {
    #[serde(rename = "setup.saved")]
    Saved {
        /// From none before the first one.
        version: FromTo<Option<i32>, i32>,
    },
}

impl Subject for &ProductName {
    type Fact = SetupFact;

    const KIND: &'static str = "setup";
    const VERSION: i32 = 1;

    fn id(self) -> String {
        self.to_string()
    }

    fn told(fact: &SetupFact) -> Option<Message> {
        match fact {
            SetupFact::Saved { .. } => None,
        }
    }
}

/// What an issue can move to.
pub(crate) enum Newer {
    Version(VersionNumber),
    /// It has the newest agents already.
    Nothing,
    /// The newest one proves a change in another way, and an issue keeps its own.
    OtherProof,
}

pub(crate) async fn newer(
    db: &mut PgConnection,
    product: &ProductName,
    than: VersionNumber,
) -> sqlx::Result<Newer> {
    let old = at(&mut *db, product, than).await?;
    Ok(match newest(db, product).await? {
        Some(Version { content: new, .. })
            if new.settings.proof.kind() != old.settings.proof.kind() =>
        {
            Newer::OtherProof
        }
        Some(Version { number, content }) if content.agents != old.agents => Newer::Version(number),
        Some(_) | None => Newer::Nothing,
    })
}
