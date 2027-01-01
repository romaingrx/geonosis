//! What the app may do. The app is made with it, and core asks for it when it starts.

use std::{collections::BTreeMap, fmt};

use serde::{Serialize, Serializer, ser::SerializeMap as _};

const RIGHTS: [Right; 3] = [
    Right {
        name: "checks",
        access: Access::Read,
    },
    Right {
        name: "contents",
        access: Access::Write,
    },
    Right {
        name: "pull_requests",
        access: Access::Write,
    },
];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Right {
    /// As GitHub's API names it.
    name: &'static str,
    access: Access,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Access {
    Read,
    Write,
}

impl Access {
    const fn name(self) -> &'static str {
        match self {
            Self::Read => "read",
            Self::Write => "write",
        }
    }

    fn is_part_of(self, granted: &str) -> bool {
        match self {
            Self::Read => ["read", "write"].contains(&granted),
            Self::Write => granted == "write",
        }
    }
}

impl fmt::Display for Right {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.name, self.access.name())
    }
}

/// The first right that is not among these, which are in the words of GitHub.
pub(super) fn missing(granted: &BTreeMap<String, String>) -> Option<Right> {
    RIGHTS.into_iter().find(|right| {
        !granted
            .get(right.name)
            .is_some_and(|granted| right.access.is_part_of(granted))
    })
}

/// Every right that the app needs, as a manifest lists them.
pub(super) struct Rights;

impl Serialize for Rights {
    fn serialize<S: Serializer>(&self, to: S) -> Result<S::Ok, S::Error> {
        let mut rights = to.serialize_map(Some(RIGHTS.len()))?;
        for Right { name, access } in RIGHTS {
            rights.serialize_entry(name, access.name())?;
        }
        rights.end()
    }
}
