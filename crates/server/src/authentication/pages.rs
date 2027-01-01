//! Where a browser goes after GitHub.

use api::sessions::SignInProblem;
use oauth2::url::{Position, Url};

/// A page of Geonosis, never one of another website.
pub(super) struct ReturnPage(String);

impl ReturnPage {
    /// The first page for everything that is not the path of a page.
    pub(super) fn parse(text: Option<&str>) -> Self {
        Self(text.and_then(path).unwrap_or_else(|| "/".to_owned()))
    }

    pub(super) fn as_str(&self) -> &str {
        &self.0
    }
}

/// Reads it like a browser does, which takes `/\evil.example` for another website.
fn path(text: &str) -> Option<String> {
    let site = Url::parse("http://127.0.0.1").ok()?;
    let url = site.join(text).ok()?;
    let page = &url[Position::BeforePath..];
    let is_page = text.starts_with('/')
        && url.origin() == site.origin()
        && !page.starts_with("//")
        && !page.starts_with("/api/");
    is_page.then(|| page.to_owned())
}

pub(super) const SIGN_IN_PAGE: &str = "/sign-in";

/// The address of the sign-in page, which says what went wrong and lets the person try again.
pub(super) fn with_problem(mut address: Url, problem: SignInProblem, page: &ReturnPage) -> Url {
    address
        .query_pairs_mut()
        .append_pair("problem", &problem.to_string())
        .append_pair("return_to", page.as_str());
    address
}
