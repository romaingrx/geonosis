//! Core as the git remote of a pod.
//!
//! Core writes each request to GitHub itself. Of what a pod sends, only the pack of an allowed
//! push goes on, so an option of the protocol that core does not know cannot get around a rule.

mod packets;
mod push;
mod routes;

pub(crate) use self::routes::routes;
