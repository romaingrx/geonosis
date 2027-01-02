mod settings;

use std::sync::Arc;

use kernel::{ids::PersonId, products::ProductName, repos::Repo};

pub use self::settings::{Chosen, Factory, Ignored, SettingsError};
use crate::setups::Program;

/// What core knows about a product. It comes from files that no agent can change. Its agents
/// are those of the [setup](crate::setups) that an issue has.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Product {
    pub name: ProductName,
    /// Who owns an issue that no person opened, and answers its questions.
    pub owner: PersonId,
    /// Every repo that a planner can choose from.
    pub repos: Vec<Repo>,
    /// Private. It holds the hidden checks.
    pub checks_repo: Repo,
    /// The image of its pods. It is on the machine already, and runs as user 1000. It holds
    /// `geo`, which starts in every pod.
    pub image: String,
    pub program: Program,
    /// Where the product runs after a merge. None when it runs nowhere, and then nothing
    /// needs a live check.
    pub live_address: Option<String>,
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
