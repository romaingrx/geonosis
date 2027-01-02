//! The rules of Geonosis. Without `std`, they cannot read a clock, a file or the
//! network, so the same input always gives the same answer.

#![no_std]

extern crate alloc;

pub mod actors;
pub mod approvals;
pub mod authorization;
pub mod characters;
pub mod comments;
pub mod commits;
pub mod criteria;
pub mod gates;
pub mod ids;
pub mod issues;
pub mod messages;
pub mod models;
pub mod products;
pub mod proofs;
pub mod reasons;
pub mod repos;
pub mod runs;
pub mod steps;
