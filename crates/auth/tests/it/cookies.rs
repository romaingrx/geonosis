use auth::{
    CookieSettings, Cookies, LocalPage, QuestionCookie, Scheme, SessionCookie, Token, Url,
    github::SignInError,
};
use axum::{
    http::{
        HeaderMap, HeaderValue,
        header::{COOKIE, SET_COOKIE},
    },
    response::IntoResponse as _,
};
use base64ct::{Base64UrlUnpadded, Encoding as _};
use sha2::{Digest as _, Sha256};
use time::Duration;

use crate::stand_in::{Mood, SECRET, StandIn};

const SETTINGS: CookieSettings = CookieSettings {
    name: "another_session",
    path: "/private",
    lifetime: Duration::days(2),
    scheme: Scheme::Https,
};
const SESSION: SessionCookie = SessionCookie::new(SETTINGS);
const QUESTION: QuestionCookie = QuestionCookie::new(CookieSettings {
    name: "another_question",
    ..SETTINGS
});

fn empty() -> Cookies {
    Cookies::of(&HeaderMap::new())
}

/// The one cookie that the browser gets.
fn sent(cookies: Cookies) -> String {
    let response = (cookies, ()).into_response();
    let mut all = response.headers().get_all(SET_COOKIE).iter();
    let cookie = all.next().unwrap().to_str().unwrap().to_owned();
    assert_eq!(all.next(), None);
    cookie
}

/// The browser comes back with the cookie.
fn back(cookie: &str) -> Cookies {
    let (pair, _) = cookie.split_once(';').unwrap();
    Cookies::of(&HeaderMap::from_iter([(
        COOKIE,
        HeaderValue::from_str(pair).unwrap(),
    )]))
}

#[test]
fn a_session_lives_in_a_cookie_that_no_script_reads() {
    let token = Token::random();
    let hash = token.hash();
    let cookie = sent(SESSION.keep(empty(), token));
    let (pair, attributes) = cookie.split_once("; ").unwrap();
    let mut attributes: Vec<_> = attributes.split("; ").collect();
    attributes.sort_unstable();
    assert_eq!(
        attributes,
        [
            "HttpOnly",
            "Max-Age=172800",
            "Path=/private",
            "SameSite=Lax",
            "Secure"
        ]
    );
    let secret = pair.strip_prefix("another_session=").unwrap();
    assert_eq!(Base64UrlUnpadded::decode_vec(secret).unwrap().len(), 32);
    assert_eq!(
        hash.as_bytes().as_slice(),
        Sha256::digest(secret).as_slice()
    );

    let again = back(&cookie);
    let presented = SESSION.token(&again).unwrap();
    assert_eq!(presented.hash(), hash);
    assert!(!format!("{again:?} {presented:?}").contains(secret));
    let end = sent(SESSION.end(again));
    assert!(end.starts_with("another_session=;"), "{end}");
    assert!(end.contains("Max-Age=0") && end.contains("Path=/private"));
}

#[test]
fn a_page_without_encryption_still_keeps_its_cookie() {
    let local = SessionCookie::new(CookieSettings {
        scheme: Scheme::Http,
        ..SETTINGS
    });
    let cookie = sent(local.keep(empty(), Token::random()));
    assert!(!cookie.contains("Secure"), "{cookie}");
}

#[test]
fn nobody_without_a_cookie_has_a_session() {
    assert!(SESSION.token(&empty()).is_none());
}

#[tokio::test]
async fn a_question_comes_back_once() {
    let github = StandIn::new(Mood::Answers).await;
    let sign_in = github.sign_in();
    let callback = Url::parse("https://another.example/back").unwrap();
    let (at_github, question) = sign_in.ask(callback, LocalPage::parse("/wanted"));
    let cookie = sent(QUESTION.keep(empty(), &question));
    let (cookies, found) = QUESTION.take(back(&cookie));
    assert!(sent(cookies).contains("Max-Age=0"));
    let taken = found.unwrap();
    assert_eq!(taken.page().as_str(), "/wanted");
    let answer = github.allow(&at_github);
    let consent = taken.answered_by(answer.clone()).unwrap();
    assert_eq!(sign_in.user(consent).await.unwrap().get(), 7);

    // Who kept the cookie gets nothing, because GitHub takes each code once.
    let (_, copy) = QUESTION.take(back(&cookie));
    let second = copy.unwrap().answered_by(answer).unwrap();
    let again = sign_in.user(second).await;
    assert!(matches!(again, Err(SignInError::Code(_))));
    let (_, unreadable) = QUESTION.take(back("another_question=guess;"));
    assert!(unreadable.is_none());
}

#[tokio::test]
async fn no_secret_is_in_the_debug_output() {
    let github = StandIn::new(Mood::Answers).await;
    let sign_in = github.sign_in();
    let callback = Url::parse("https://another.example/back").unwrap();
    let (at_github, question) = sign_in.ask(callback, LocalPage::default());
    let cookies = back(&sent(QUESTION.keep(empty(), &question)));
    let before = format!("{:?} {sign_in:?} {question:?}", github.settings(SECRET));
    let answer = github.allow(&at_github);
    let state = answer.state.clone().unwrap();
    let consent = question.answered_by(answer).unwrap();
    let shown = format!("{before} {cookies:?} {consent:?}");
    for secret in [SECRET, &state] {
        assert!(!shown.contains(secret), "{shown}");
    }
}
