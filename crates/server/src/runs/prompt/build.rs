use super::{Quoted, Wanted, join};

/// Everything that a builder gets to know. What the hidden checks found has no place here.
pub(in crate::runs) struct BuildBrief {
    pub(in crate::runs) wanted: Wanted,
    /// What happened since the last attempt began, with the words of who said it. From old to
    /// new.
    pub(in crate::runs) messages: Vec<(&'static str, Option<String>)>,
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
        let messages: Vec<_> = self.messages.iter().map(message).collect();
        sections.push((
            "Why the last attempt was not good enough",
            messages.join("\n\n"),
        ));
        Ok(join(RULES, sections))
    }
}

fn message((what, words): &(&str, Option<String>)) -> String {
    match words {
        Some(words) => format!("{what}\n\n{}", Quoted(words)),
        None => (*what).to_owned(),
    }
}
