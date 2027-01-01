//! Everything that changes is written here together with what happened.

mod changes;
mod facts;
mod past;
mod recorded;
mod store;

pub(crate) use self::{
    changes::changed,
    past::Past,
    store::{facts, page},
};
pub use self::{
    changes::{Authorized, Change, Core, Open},
    facts::{Entry, FromTo, Message, Quote, Subject},
    recorded::{Recorded, Saved},
};
