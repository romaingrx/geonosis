//! What Geonosis chooses about its sign-in. `main.rs` reads what differs between machines.

use std::time::Duration as Limit;

use auth::{CookieSettings, QuestionCookie, SessionCookie};
use time::Duration;

use crate::address::{API, SCHEME};

/// Where a browser starts to sign in.
pub(super) const WAY_TO_GITHUB: &str = "/api/session/github";

/// Where GitHub sends it back. The app on GitHub knows this address.
pub(crate) const WAY_BACK: &str = "/api/session/github/callback";

/// The page that says what went wrong and lets the person try again.
pub(super) const SIGN_IN_PAGE: &str = "/sign-in";

/// For all calls of one sign-in.
pub(crate) const GITHUB_LIMIT: Limit = Limit::from_secs(5);

/// A session ends when nobody used it for this long.
pub(super) const SESSION_REST: Duration = Duration::days(14);

/// The use of a session is saved at most this often.
pub(super) const SESSION_STEP: Duration = Duration::hours(1);
const _: () = assert!(SESSION_STEP.whole_seconds() < SESSION_REST.whole_seconds());

/// The browser keeps the cookie longer than any session without use.
pub(crate) const SESSION: SessionCookie = SessionCookie::new(CookieSettings {
    name: "geonosis_session",
    path: API,
    lifetime: Duration::days(365),
    scheme: SCHEME,
});

pub(super) const QUESTION: QuestionCookie = QuestionCookie::new(CookieSettings {
    name: "geonosis_sign_in",
    path: WAY_TO_GITHUB,
    lifetime: Duration::minutes(10),
    scheme: SCHEME,
});
