use kernel::{ids::PersonId, products::ProductName, repos::Repo};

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
    /// Where the product runs after a merge. None when it runs nowhere, and then nothing
    /// needs a live check.
    pub live_address: Option<String>,
}
