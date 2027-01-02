use std::fmt;

use kernel::{issues::Proving, repos::Commits};

use super::{ASKING, Quoted, Section, Wanted, earlier_section, join};
use crate::{decisions::Earlier, runs::messages::Message};

/// Everything that a builder gets to know. What the hidden checks found has no place here.
pub(in crate::runs) struct BuildBrief {
    pub(in crate::runs) wanted: Wanted,
    pub(in crate::runs) description: Section,
    pub(in crate::runs) comments: Section,
    /// What an earlier run built on, when this one goes on from there.
    pub(in crate::runs) goes_on_from: Option<Commits>,
    /// From old to new.
    pub(in crate::runs) earlier: Vec<Earlier>,
    /// From old to new.
    pub(in crate::runs) messages: Vec<Message>,
    pub(in crate::runs) proving: Proving,
}

const RULES: &str = "\
Build the change below in the repo in this folder, and follow the instructions of the repo.

- Commit everything on the current branch. What is not committed is lost.
- The change lands as one pull request, unless you name its parts. Then each part becomes a pull
  request with one commit, in your order. Name parts only when each one makes sense alone and
  keeps the checks of the repo green, because main is at that state between them.
- A part ends at one of your commits, and the next part starts there. The last part ends at your
  last commit.
";

const HIDDEN_CHECKS: &str = "\
- Checks that you do not see test the change afterwards. They know only what is written below.
  Never ask a person about them.
";

const REPO_CHECKS: &str = "\
- Only a reviewer and the checks of the repo judge the change. So write a test for each thing
  that must be true, and let a check of the repo run it.
";

impl BuildBrief {
    pub(in crate::runs) fn prompt(&self) -> serde_json::Result<String> {
        let mut sections = self.wanted.sections()?;
        sections.extend([
            self.description.clone(),
            ("Where you start", self.start()),
            self.comments.clone(),
            earlier_section(&self.earlier),
        ]);
        let messages: Vec<_> = self.messages.iter().map(ToString::to_string).collect();
        sections.push((
            "Why the last attempt was not good enough",
            messages.join("\n\n"),
        ));
        let judges = match self.proving {
            Proving::HiddenChecks => HIDDEN_CHECKS,
            Proving::RepoChecks { .. } => REPO_CHECKS,
        };
        Ok(join(&format!("{RULES}{judges}{ASKING}"), sections))
    }

    fn start(&self) -> String {
        let bases = self.goes_on_from.iter().flatten();
        let bases: Vec<_> = bases
            .map(|(_, base)| format!("`{}`", base.as_str()))
            .collect();
        if bases.is_empty() {
            return String::new();
        }
        format!(
            "The branch holds what an earlier run built on top of {}. Go on from there and keep \
             its commits. A part can end at one of them. When nothing is left to change, add no \
             commit.",
            bases.join(" and ")
        )
    }
}

impl fmt::Display for Message {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let Self { sentence, quote } = self;
        f.write_str(sentence)?;
        match quote {
            Some(quote) => write!(f, "\n\n{}", Quoted(quote)),
            None => Ok(()),
        }
    }
}
