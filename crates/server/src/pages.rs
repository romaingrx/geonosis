use std::str::FromStr;

use api::{
    errors::ErrorCode,
    pages::{Page, PageQuery},
};
use thiserror::Error;

use crate::http::Failure;

/// The part of a list to read, with the key of the last item before it.
pub(crate) struct Slice<K> {
    pub(crate) after: Option<K>,
    limit: u16,
}

#[derive(Debug, Error)]
pub(crate) enum InvalidPage {
    #[error("this cursor did not come from this list")]
    Cursor,
    #[error("a page has 1 to {} items", PageQuery::MAX_LIMIT)]
    Limit,
}

impl<K: FromStr> TryFrom<PageQuery> for Slice<K> {
    type Error = InvalidPage;

    fn try_from(query: PageQuery) -> Result<Self, InvalidPage> {
        let limit = query.limit.unwrap_or(PageQuery::DEFAULT_LIMIT);
        if !(1..=PageQuery::MAX_LIMIT).contains(&limit) {
            return Err(InvalidPage::Limit);
        }
        let after = query
            .cursor
            .map(|cursor| cursor.parse().ok().ok_or(InvalidPage::Cursor))
            .transpose()?;
        Ok(Self { after, limit })
    }
}

impl<K> Slice<K> {
    pub(crate) const fn limit(&self) -> u16 {
        self.limit
    }
}

impl<K: ToString> Slice<K> {
    /// How many rows to ask for. One more than the page shows if there is a next one.
    pub(crate) fn rows(&self) -> i64 {
        i64::from(self.limit).saturating_add(1)
    }

    pub(crate) fn page<R, T: From<R>>(&self, mut rows: Vec<R>, key: impl Fn(&R) -> K) -> Page<T> {
        let limit = usize::from(self.limit);
        let is_last = rows.len() <= limit;
        rows.truncate(limit);
        let last = if is_last { None } else { rows.last() };
        Page {
            next: last.map(|row| key(row).to_string()),
            items: rows.into_iter().map(T::from).collect(),
        }
    }
}

impl From<InvalidPage> for Failure {
    fn from(error: InvalidPage) -> Self {
        Self::new(ErrorCode::InvalidRequest, &error)
    }
}
