use std::fmt;

use oauth2::url::{Position, Url};
use serde::Deserialize;

/// A page of the own website, never one of another.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(from = "String")]
pub struct LocalPage(String);

impl LocalPage {
    /// The first page for everything that is not the path of a page.
    #[must_use]
    pub fn parse(text: &str) -> Self {
        path(text).map_or_else(Self::default, Self)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// The first page in place of `folder` and everything below it.
    #[must_use]
    pub fn outside(self, folder: &str) -> Self {
        let rest = self.0.strip_prefix(folder);
        if rest.is_some_and(|rest| rest.is_empty() || rest.starts_with(['/', '?', '#'])) {
            Self::default()
        } else {
            self
        }
    }
}

/// The first page.
impl Default for LocalPage {
    fn default() -> Self {
        Self("/".to_owned())
    }
}

impl From<String> for LocalPage {
    fn from(text: String) -> Self {
        Self::parse(&text)
    }
}

impl fmt::Display for LocalPage {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

/// Reads it like a browser does, which takes `/\evil.example` for another website.
fn path(text: &str) -> Option<String> {
    let site = Url::parse("http://127.0.0.1").ok()?;
    let url = site.join(text).ok()?;
    let page = &url[Position::BeforePath..];
    let is_page = text.starts_with('/') && url.origin() == site.origin() && !page.starts_with("//");
    is_page.then(|| page.to_owned())
}
