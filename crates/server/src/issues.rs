mod change;
mod code;
mod description;
mod feed;
mod messages;
mod open_decisions;
mod origins;
mod planning;
mod routes;
mod saved;
mod service;
mod setup;
mod store;

use api::{feed::Setback, issues as wire};
use kernel::{
    approvals::Version,
    ids::{GoalId, IssueId, PersonId, RunId},
    issues::{IssueState, Title},
    products::ProductName,
    steps::{self, Blame},
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    documents::VersionNumber,
    history::{Entry, FromTo, Message, Quote, Subject},
    keys::Key as _,
    numbers::{GoalNumber, IssueNumber},
    people::Login,
    wire::{issue_state, setback},
};

pub use self::{
    description::{Description, InvalidDescription},
    planning::InvalidPlan,
    service::{DropError, Issues},
};
pub(crate) use self::{
    description::{description, description_at, document},
    messages::waiting,
    planning::Plan,
    routes::{Contract, routes},
    saved::{Saved, current_covers, lock},
    store::{
        Planned, find_by_number, forget_failures, in_progress, open_owner, planned, state_around,
    },
};

pub(crate) struct Issue {
    pub(crate) id: IssueId,
    pub(crate) number: IssueNumber,
    pub(crate) product: ProductName,
    pub(crate) title: Title,
    pub(crate) state: IssueState,
    pub(crate) owner: Login,
    pub(crate) goal: Option<GoalNumber>,
}

impl Issue {
    fn created(&self) -> sqlx::Result<Entry> {
        let created = IssueFact::Created { id: self.id.uuid() };
        Entry::new(&self.product, self.number, &created)
    }
}

impl Planned {
    pub(crate) fn goal(&self) -> Option<GoalId> {
        self.goal.map(Into::into)
    }

    pub(crate) fn owner(&self) -> PersonId {
        self.owner.into()
    }

    /// For the commit of a part. One without a title has that of the issue.
    pub(crate) fn commit_message(&self, part: Option<&Title>) -> String {
        format!(
            "{}\n\nGeonosis issue {}\n",
            part.unwrap_or(&self.title).as_str(),
            self.number
        )
    }
}

impl Saved {
    fn entry(&self, fact: &IssueFact) -> sqlx::Result<Entry> {
        Entry::new(&self.product, self.number, fact)
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum IssueFact {
    #[serde(rename = "issue.created")]
    Created { id: Uuid },
    #[serde(rename = "issue.advanced")]
    Advanced { state: FromTo<wire::IssueState> },
    #[serde(rename = "issue.went_back")]
    WentBack {
        state: FromTo<wire::IssueState>,
        /// Whether it counts as a failure of the builder.
        failed: bool,
    },
    /// One reason why it went back to Build, right after it did.
    #[serde(rename = "issue.set_back")]
    SetBack { because: Setback },
    #[serde(rename = "issue.reassigned")]
    Reassigned { owner: FromTo<Uuid> },
    /// Its agents come from another version of the setup.
    #[serde(rename = "issue.setup_moved")]
    SetupMoved { version: FromTo<i32> },
    #[serde(rename = "issue.dropped")]
    Dropped { state: FromTo<wire::IssueState> },
    /// Names the run that handed in the plan. Its report keeps the plan.
    #[serde(rename = "issue.planned")]
    Planned {
        /// From none before the first plan.
        plan: FromTo<Option<Uuid>, Uuid>,
    },
}

impl IssueFact {
    const fn advanced(from: IssueState, to: IssueState) -> Self {
        Self::Advanced {
            state: states(from, to),
        }
    }

    fn went_back(from: IssueState, to: IssueState, blame: Blame) -> Self {
        Self::WentBack {
            state: states(from, to),
            failed: blame == Blame::Build,
        }
    }

    fn set_back(because: &steps::Setback) -> Self {
        Self::SetBack {
            because: setback(because),
        }
    }

    fn reassigned(from: PersonId, to: PersonId) -> Self {
        Self::Reassigned {
            owner: FromTo::ids(from, to),
        }
    }

    const fn setup_moved(from: VersionNumber, to: VersionNumber) -> Self {
        Self::SetupMoved {
            version: FromTo {
                from: from.get(),
                to: to.get(),
            },
        }
    }

    const fn dropped(from: IssueState) -> Self {
        Self::Dropped {
            state: states(from, IssueState::Closed),
        }
    }

    pub(crate) fn planned(from: Option<RunId>, to: RunId) -> Self {
        Self::Planned {
            plan: FromTo {
                from: from.map(RunId::uuid),
                to: to.uuid(),
            },
        }
    }

    fn people(&self) -> Vec<Uuid> {
        match self {
            Self::Reassigned { owner } => vec![owner.from, owner.to],
            Self::Created { .. }
            | Self::Advanced { .. }
            | Self::WentBack { .. }
            | Self::SetBack { .. }
            | Self::SetupMoved { .. }
            | Self::Dropped { .. }
            | Self::Planned { .. } => Vec::new(),
        }
    }
}

const fn states(from: IssueState, to: IssueState) -> FromTo<wire::IssueState> {
    FromTo {
        from: issue_state(from),
        to: issue_state(to),
    }
}

impl Subject for IssueNumber {
    type Fact = IssueFact;

    const KIND: &'static str = "issue";
    const VERSION: i32 = 1;

    fn id(self) -> String {
        self.to_string()
    }

    fn told(fact: &IssueFact) -> Option<Message> {
        match fact {
            IssueFact::SetBack { because } => Some(told(because)),
            IssueFact::Created { .. }
            | IssueFact::Advanced { .. }
            | IssueFact::WentBack { .. }
            | IssueFact::Reassigned { .. }
            | IssueFact::SetupMoved { .. }
            | IssueFact::Dropped { .. }
            | IssueFact::Planned { .. } => None,
        }
    }
}

fn told(because: &Setback) -> Message {
    let quoting =
        |sentence, run: &Uuid| Message::quoting(sentence, Quote::Run(RunId::from_uuid(*run)));
    match because {
        Setback::Build { run } => quoting("The build itself failed.", run),
        Setback::Review { run } => quoting("A reviewer refused it.", run),
        Setback::RequiredChecks { run } => quoting(
            "It was not merged, because these checks of the repo failed.",
            run,
        ),
        Setback::Map { run } => quoting("The map in the code is not true for it.", run),
        Setback::HiddenChecks => Message::new(
            "It failed the checks that you do not see. Nobody can tell you more about them.",
        ),
        Setback::LiveCheck => Message::new(
            "It was merged, did not work in the running product, and was taken out again.",
        ),
        Setback::Conflict => Message::new("It could not be combined with the main branch."),
        Setback::SameMap => Message::new("It did not make the planned change of the map."),
        Setback::Refused { version } => Message::quoting(
            "A person refused to merge it.",
            Quote::Refusal(Version::new(version.clone())),
        ),
    }
}
