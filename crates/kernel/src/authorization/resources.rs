use crate::{ids::IssueId, products::ProductName};

/// What an action is about: a product, or one issue in it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Resource {
    pub product: ProductName,
    pub issue: Option<IssueId>,
}

impl Resource {
    #[must_use]
    pub fn product(product: &ProductName) -> Self {
        Self::new(product, None)
    }

    #[must_use]
    pub fn issue(product: &ProductName, issue: IssueId) -> Self {
        Self::new(product, Some(issue))
    }

    #[must_use]
    pub fn new(product: &ProductName, issue: Option<IssueId>) -> Self {
        Self {
            product: product.clone(),
            issue,
        }
    }
}
