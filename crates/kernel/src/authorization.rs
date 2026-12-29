//! Decides what each caller may do. A principal asks for an action on a resource.

mod actions;
mod principals;
mod resources;
mod roles;

use thiserror::Error;

use self::roles::Scope;
pub use self::{actions::Action, principals::Principal, resources::Resource, roles::Role};

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum Denied {
    /// Whoever asks must not learn that the resource exists.
    #[error("you have no access to this product")]
    Hidden,
    #[error("you may not do this")]
    Refused,
}

/// The role and the kind of principal must both allow it.
///
/// # Errors
///
/// Returns an error when one of them does not.
pub fn authorize(principal: Principal, action: Action, resource: &Resource) -> Result<(), Denied> {
    let role = principal.role().ok_or(Denied::Hidden)?;
    let is_in_scope = match role.scope(action) {
        Scope::Any => true,
        Scope::Own => action.is_own(principal),
    };
    if is_in_scope && principal.permits(action, resource) {
        Ok(())
    } else {
        Err(Denied::Refused)
    }
}
