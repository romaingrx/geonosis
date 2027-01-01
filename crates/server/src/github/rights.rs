//! What the app may do. The app is made with it, and core asks for it when it starts.

use std::{collections::BTreeMap, fmt};

use serde::{Deserialize, Serialize};

/// Named as in GitHub's API.
const RIGHTS: [(&str, Access); 3] = [
    ("checks", Access::Read),
    ("contents", Access::Write),
    ("pull_requests", Access::Write),
];

/// Each one includes those before it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum Access {
    Read,
    Write,
    Admin,
}

pub(super) type Rights = BTreeMap<String, Access>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Right {
    name: &'static str,
    access: Access,
}

pub(super) fn needed() -> Rights {
    RIGHTS
        .map(|(name, access)| (name.to_owned(), access))
        .into()
}

pub(super) fn missing(granted: &Rights) -> Option<Right> {
    RIGHTS
        .into_iter()
        .find(|(name, access)| granted.get(*name) < Some(access))
        .map(|(name, access)| Right { name, access })
}

impl fmt::Display for Right {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: ", self.name)?;
        self.access.serialize(f)
    }
}
