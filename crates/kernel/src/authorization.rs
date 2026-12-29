//! Decides what each caller may do. The words are those of `OpenID` `AuthZEN`: a principal
//! asks for an action on a resource, in a context, which here is the channel.

mod actions;
mod channels;
mod resources;
mod roles;

use thiserror::Error;

use self::roles::Scope;
pub use self::{actions::Action, channels::Channel, resources::Resource, roles::Role};
use crate::ids::PersonId;

/// The person who asks, or for whom a run works.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Principal {
    pub person: PersonId,
    /// In the product of the resource. None when they may not know that it exists.
    pub role: Option<Role>,
}

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum Denied {
    /// Whoever asks must not learn that the resource exists.
    #[error("you have no access to this product")]
    Hidden,
    #[error("you may not do this")]
    Refused,
}

/// Role, channel and resource must all allow it.
///
/// # Errors
///
/// Returns an error when one of them does not.
pub fn authorize(
    principal: Principal,
    channel: Channel,
    action: Action,
    resource: &Resource,
) -> Result<(), Denied> {
    let role = principal.role.ok_or(Denied::Hidden)?;
    let is_in_scope = match role.scope(action) {
        Scope::Any => true,
        Scope::Own => action.is_own(principal.person),
    };
    if is_in_scope && channel.permits(action, resource) {
        Ok(())
    } else {
        Err(Denied::Refused)
    }
}
