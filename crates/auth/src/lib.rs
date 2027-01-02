//! Proves who is asking.
//!
//! The server that uses it remembers the answer and decides what this person may do. It also
//! brings its own names, addresses and limits. What keeps a secret safe is fixed here.

mod cookies;
pub mod github;
mod pages;
mod sessions;
mod websites;

pub use oauth2::{ClientId, ClientSecret, url::Url};

pub use self::{
    cookies::{CookieSettings, Cookies, QuestionCookie, Scheme, SessionCookie},
    pages::LocalPage,
    sessions::{Token, TokenHash},
    websites::refuse_foreign_pages,
};
