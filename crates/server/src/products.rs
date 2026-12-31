mod settings;

use std::sync::Arc;

use api::checks::FilePath;
use kernel::{ids::PersonId, products::ProductName, repos::Repo, runs::Role};

pub use self::settings::{Settings, SettingsError};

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
    /// `geo`, which starts in every pod.
    pub image: String,
    pub program: Program,
    pub agents: Agents,
    /// Where the product runs after a merge. None when it runs nowhere, and then nothing
    /// needs a live check.
    pub live_address: Option<String>,
}

/// What a user of the product runs, and what the hidden checks try.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Program {
    /// For `sh` in the folder of the code.
    pub build: String,
    /// Where the build leaves it, seen from the same folder.
    pub path: FilePath,
}

/// The settings of every product that core works on.
#[derive(Clone, Debug, Default)]
pub struct Products(Arc<[Product]>);

impl Products {
    pub fn iter(&self) -> impl Iterator<Item = &Product> {
        self.0.iter()
    }

    pub(crate) fn find(&self, name: &ProductName) -> Option<&Product> {
        self.0.iter().find(|product| product.name == *name)
    }
}

impl FromIterator<Product> for Products {
    fn from_iter<I: IntoIterator<Item = Product>>(products: I) -> Self {
        Self(products.into_iter().collect())
    }
}

/// What does the work of a role. See decision 0006.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Agent {
    pub harness: String,
    pub provider: String,
    pub model: String,
    /// None leaves it to the harness.
    pub effort: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Agents {
    pub planner: Agent,
    pub checker: Agent,
    pub builder: Agent,
    pub reviewer: Agent,
}

impl Agents {
    #[must_use]
    pub const fn of(&self, role: Role) -> &Agent {
        match role {
            Role::Planner => &self.planner,
            Role::Checker => &self.checker,
            Role::Builder => &self.builder,
            Role::Reviewer => &self.reviewer,
        }
    }
}
