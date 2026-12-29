use kernel::{ids::PersonId, products::ProductName, repos::Repo, runs::Role};

/// What core knows about a product. It comes from the settings of the product in git,
/// never from an agent.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Product {
    pub name: ProductName,
    /// Who owns an issue that no person opened, and answers its questions.
    pub owner: PersonId,
    /// Every repo that a planner can choose from.
    pub repos: Vec<Repo>,
    /// Private. It holds the hidden checks until an issue is closed.
    pub checks_repo: Repo,
    /// The image of its pods. It is on the machine already, and runs as user 1000. It holds
    /// `geo`, which starts in the pods that hand in.
    pub image: String,
    pub models: Models,
    /// Where the product runs after a merge. None when it runs nowhere, and then nothing
    /// needs a live check.
    pub live_address: Option<String>,
}

/// The model of each role. The gateway refuses a run that asks for another one.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Models {
    pub planner: String,
    pub checker: String,
    pub builder: String,
    pub reviewer: String,
}

impl Models {
    #[must_use]
    pub fn of(&self, role: Role) -> &str {
        match role {
            Role::Planner => &self.planner,
            Role::Checker => &self.checker,
            Role::Builder => &self.builder,
            Role::Reviewer => &self.reviewer,
        }
    }
}
