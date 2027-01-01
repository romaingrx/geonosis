//! Both cookies, which no script can read.
//!
//! They are not `Secure`, because Safari keeps no such cookie for a page at `http://127.0.0.1`.

use axum_extra::extract::{
    CookieJar,
    cookie::{Cookie, SameSite},
};
use time::Duration;

use crate::{authentication::Token, github::WAY_TO_GITHUB};

const SESSION: &str = "geonosis_session";
const QUESTION: &str = "geonosis_sign_in";

/// The server ends a session earlier when nobody uses it.
const SESSION_LIMIT: Duration = Duration::days(365);
const QUESTION_LIMIT: Duration = Duration::minutes(10);

pub(crate) fn session(jar: &CookieJar) -> Option<Token> {
    jar.get(SESSION)
        .map(|cookie| Token::presented(cookie.value()))
}

pub(crate) fn keep_session(jar: CookieJar, token: Token) -> CookieJar {
    let cookie = Cookie::build((SESSION, token.into_secret())).max_age(SESSION_LIMIT);
    jar.add(hidden(cookie.build(), "/api"))
}

pub(crate) fn end_session(jar: CookieJar) -> CookieJar {
    jar.remove(hidden(Cookie::from(SESSION), "/api"))
}

/// Remembers what this browser asked GitHub, until it comes back.
pub(crate) fn keep_question(jar: CookieJar, question: String) -> CookieJar {
    let cookie = Cookie::build((QUESTION, question)).max_age(QUESTION_LIMIT);
    jar.add(hidden(cookie.build(), WAY_TO_GITHUB))
}

/// Takes the question out, so that it has one answer.
pub(crate) fn take_question(jar: CookieJar) -> (CookieJar, Option<String>) {
    let question = jar.get(QUESTION).map(|cookie| cookie.value().to_owned());
    let jar = jar.remove(hidden(Cookie::from(QUESTION), WAY_TO_GITHUB));
    (jar, question)
}

fn hidden(mut cookie: Cookie<'static>, path: &'static str) -> Cookie<'static> {
    cookie.set_path(path);
    cookie.set_http_only(true);
    // GitHub sends the browser back with a link, which `Strict` would not count.
    cookie.set_same_site(SameSite::Lax);
    cookie
}
