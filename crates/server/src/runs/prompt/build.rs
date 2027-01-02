use std::fmt;

use super::{Quoted, Section, Wanted, join};
use crate::runs::messages::Message;

/// Everything that a builder gets to know. What the hidden checks found has no place here.
pub(in crate::runs) struct BuildBrief {
    pub(in crate::runs) wanted: Wanted,
    pub(in crate::runs) description: Section,
    pub(in crate::runs) comments: Section,
    /// From old to new.
    pub(in crate::runs) messages: Vec<Message>,
}

const RULES: &str = "\
Build the change below in the repo in this folder, and follow the instructions of the repo.

- Commit everything on the current branch. What is not committed is lost.
- Nobody can answer a question. Decide yourself, and say what you decided.
- Checks that you do not see test the change afterwards. They know only what is written below.
- The change lands as one pull request, unless you name its parts. Then each part becomes a pull
  request with one commit, in your order. Name parts only when each one makes sense alone and
  keeps the checks of the repo green, because main is at that state between them.
- A part ends at one of your commits, and the next part starts there. The last part ends at your
  last commit.
";

impl BuildBrief {
    pub(in crate::runs) fn prompt(&self) -> serde_json::Result<String> {
        let mut sections = self.wanted.sections()?;
        sections.extend([self.description.clone(), self.comments.clone()]);
        let messages: Vec<_> = self.messages.iter().map(ToString::to_string).collect();
        sections.push((
            "Why the last attempt was not good enough",
            messages.join("\n\n"),
        ));
        Ok(join(RULES, sections))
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
