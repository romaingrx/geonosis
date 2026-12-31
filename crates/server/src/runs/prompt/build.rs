use std::fmt;

use super::{Quoted, Wanted, join};

/// Everything that a builder gets to know. What the hidden checks found has no place here.
pub(in crate::runs) struct BuildBrief {
    pub(in crate::runs) wanted: Wanted,
    pub(in crate::runs) setback: Option<Reason>,
}

/// Why the last attempt came back, with the words of who said it.
pub(in crate::runs) enum Reason {
    Build(Option<String>),
    Review(Option<String>),
    Refused(String),
    HiddenChecks,
    LiveCheck,
    Conflict,
    SameMap,
}

const RULES: &str = "\
Build the change below in the repo in this folder, and follow the instructions of the repo.

- Commit everything on the current branch. What is not committed is lost.
- Nobody can answer a question. Decide yourself, and say what you decided.
- Checks that you do not see test the change afterwards. They know only what is written below.
- End with a short message that says what you did.
";

impl BuildBrief {
    pub(in crate::runs) fn prompt(&self) -> serde_json::Result<String> {
        let mut sections = self.wanted.sections()?;
        if let Some(reason) = &self.setback {
            sections.push((
                "Why the last attempt was not good enough",
                reason.to_string(),
            ));
        }
        Ok(join(RULES, sections))
    }
}

impl fmt::Display for Reason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let (what, words) = match self {
            Self::Build(words) => ("The build itself failed.", words.as_deref()),
            Self::Review(words) => ("A reviewer refused it.", words.as_deref()),
            Self::Refused(words) => ("A person refused to merge it.", Some(words.as_str())),
            Self::HiddenChecks => (
                "It failed the checks that you do not see. Nobody can tell you more about them.",
                None,
            ),
            Self::LiveCheck => (
                "It was merged, did not work in the running product, and was taken out again.",
                None,
            ),
            Self::Conflict => ("It could not be combined with the main branch.", None),
            Self::SameMap => ("It did not make the planned change of the map.", None),
        };
        f.write_str(what)?;
        match words {
            Some(words) => write!(f, "\n\n{}", Quoted(words)),
            None => Ok(()),
        }
    }
}
