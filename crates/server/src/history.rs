//! Everything that changes is written here together with what happened.

mod changes;
mod facts;
mod recorded;
mod store;

pub(crate) use self::{changes::changed, facts::FromTo};
pub use self::{
    changes::{Authorized, Change, Core, Open},
    facts::{Entry, Fact, Subject},
    recorded::{Recorded, Saved},
};
