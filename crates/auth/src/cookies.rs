use std::{convert::Infallible, fmt, future};

use axum::{
    extract::FromRequestParts,
    http::{HeaderMap, request::Parts},
    response::{IntoResponseParts, ResponseParts},
};
use axum_extra::extract::{
    CookieJar,
    cookie::{Cookie, SameSite},
};
use time::Duration;

use crate::{github::Question, sessions::Token};

/// The cookies of one browser. Return them with the response, or nothing changes.
#[must_use]
#[derive(Clone)]
pub struct Cookies(CookieJar);

/// How a browser reaches the server.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Scheme {
    /// Only on the same machine. Safari keeps no `Secure` cookie of `http://127.0.0.1`.
    Http,
    Https,
}

#[derive(Clone, Copy, Debug)]
pub struct CookieSettings {
    pub name: &'static str,
    /// The browser sends it only to this path and below.
    pub path: &'static str,
    pub lifetime: Duration,
    pub scheme: Scheme,
}

/// Keeps the [`Token`] of a session.
#[derive(Clone, Copy, Debug)]
pub struct SessionCookie(CookieSettings);

/// Keeps a [`Question`] until the browser comes back with the answer.
#[derive(Clone, Copy, Debug)]
pub struct QuestionCookie(CookieSettings);

impl Cookies {
    pub fn of(headers: &HeaderMap) -> Self {
        Self(CookieJar::from_headers(headers))
    }
}

impl<S: Sync> FromRequestParts<S> for Cookies {
    type Rejection = Infallible;

    fn from_request_parts(
        parts: &mut Parts,
        _state: &S,
    ) -> impl Future<Output = Result<Self, Infallible>> {
        future::ready(Ok(Self::of(&parts.headers)))
    }
}

impl IntoResponseParts for Cookies {
    type Error = Infallible;

    fn into_response_parts(self, response: ResponseParts) -> Result<ResponseParts, Infallible> {
        self.0.into_response_parts(response)
    }
}

/// Without the values, which are secrets.
impl fmt::Debug for Cookies {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_list()
            .entries(self.0.iter().map(Cookie::name))
            .finish()
    }
}

impl SessionCookie {
    #[must_use]
    pub const fn new(settings: CookieSettings) -> Self {
        Self(settings)
    }

    #[must_use]
    pub fn token(&self, cookies: &Cookies) -> Option<Token> {
        self.0.value(cookies).map(Token::presented)
    }

    pub fn keep(&self, cookies: Cookies, token: Token) -> Cookies {
        self.0.keep(cookies, token.into_secret())
    }

    pub fn end(&self, cookies: Cookies) -> Cookies {
        self.0.end(cookies)
    }
}

impl QuestionCookie {
    #[must_use]
    pub const fn new(settings: CookieSettings) -> Self {
        Self(settings)
    }

    pub fn keep(&self, cookies: Cookies, question: &Question) -> Cookies {
        self.0.keep(cookies, question.to_cookie())
    }

    /// Takes the question out, so that it has one answer. Another program on this machine can
    /// write the cookie too, so an unreadable one is none.
    pub fn take(&self, cookies: Cookies) -> (Cookies, Option<Question>) {
        let question = self.0.value(&cookies).and_then(Question::from_cookie);
        (self.0.end(cookies), question)
    }
}

impl Scheme {
    /// As at the start of an address.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Http => "http",
            Self::Https => "https",
        }
    }
}

impl CookieSettings {
    fn value<'c>(&self, cookies: &'c Cookies) -> Option<&'c str> {
        cookies.0.get(self.name).map(Cookie::value)
    }

    fn keep(&self, cookies: Cookies, value: String) -> Cookies {
        let mut cookie = self.hidden(value);
        cookie.set_max_age(self.lifetime);
        Cookies(cookies.0.add(cookie))
    }

    fn end(&self, cookies: Cookies) -> Cookies {
        Cookies(cookies.0.remove(self.hidden(String::new())))
    }

    /// No script can read it.
    fn hidden(&self, value: String) -> Cookie<'static> {
        Cookie::build((self.name, value))
            .path(self.path)
            .http_only(true)
            .secure(self.scheme == Scheme::Https)
            // A way to sign in sends the browser back with a link, which `Strict` would not count.
            .same_site(SameSite::Lax)
            .build()
    }
}
