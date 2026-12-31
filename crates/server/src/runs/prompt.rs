//! The words with which core tells an agent what to build. Only `geo` knows the harness that
//! reads them.

use std::fmt;

use api::{changes::Covered, maps::MapDifference};
use kernel::issues::Title;

use crate::goals::Goal;

/// Everything that a builder gets to know. What the hidden checks found has no place here.
pub(super) struct Brief {
    pub(super) title: Title,
    pub(super) goal: Option<Goal>,
    pub(super) covers: Vec<Covered>,
    pub(super) map_change: Vec<MapDifference>,
    pub(super) setback: Option<Reason>,
}

/// Why the last attempt came back, with the words of who said it.
pub(super) enum Reason {
    Build(Option<String>),
    Review(Option<String>),
    Refused(String),
    HiddenChecks,
    LiveCheck,
    Conflict,
    SameMap,
}

// A harness reads some first characters as a command, so the words of a person never come first.
const RULES: &str = "\
Build the change below in the repo in this folder, and follow the instructions of the repo.

- Commit everything on the current branch. What is not committed is lost.
- Nobody can answer a question. Decide yourself, and say what you decided.
- Checks that you do not see test the change afterwards. They know only what is written below.
- End with a short message that says what you did.
";

impl Brief {
    pub(super) fn prompt(&self) -> serde_json::Result<String> {
        let mut sections = vec![("The change", self.title.as_str().to_owned())];
        if let Some(goal) = &self.goal {
            sections.extend([
                ("The goal", goal.text.outcome.clone()),
                ("Why", goal.text.why.clone()),
                ("What others can call or see", goal.text.interface.clone()),
            ]);
        }
        let covered: Vec<_> = self
            .covers
            .iter()
            .filter_map(|one| self.line(one))
            .collect();
        sections.push(("What has to be true", covered.join("\n")));
        sections.push(("The map", self.map()?));
        if let Some(reason) = &self.setback {
            sections.push((
                "Why the last attempt was not good enough",
                reason.to_string(),
            ));
        }
        Ok(sections
            .into_iter()
            .filter(|(_, text)| !text.is_empty())
            .fold(RULES.to_owned(), |prompt, (heading, text)| {
                format!("{prompt}\n# {heading}\n\n{text}\n")
            }))
    }

    /// None for a criterion that the goal does not have any more.
    fn line(&self, covered: &Covered) -> Option<String> {
        match covered {
            Covered::Criterion { id, .. } => {
                let criterion = self.goal.as_ref()?.criterion(id)?;
                Some(format!(
                    "- {}\n  How to see it: {}",
                    criterion.text, criterion.check
                ))
            }
            Covered::Promise { text, .. } => Some(format!("- {text}")),
        }
    }

    fn map(&self) -> serde_json::Result<String> {
        if self.map_change.is_empty() {
            return Ok("The map of the product stays as it is.".to_owned());
        }
        let differences: Vec<_> = self
            .map_change
            .iter()
            .map(|difference| Ok(format!("- `{}`", serde_json::to_string(difference)?)))
            .collect::<serde_json::Result<_>>()?;
        Ok(format!(
            "Change the map of the product exactly like this:\n\n{}",
            differences.join("\n")
        ))
    }
}

/// Keeps the prompt short enough for a model.
const WORDS_LIMIT: usize = 10_000;

/// Splits also where only some readers see a new line, which [`str::lines`] does not.
fn lines(text: &str) -> impl Iterator<Item = &str> {
    const BREAKS: [char; 6] = ['\r', '\u{B}', '\u{C}', '\u{85}', '\u{2028}', '\u{2029}'];
    text.lines().flat_map(|line| line.split(BREAKS))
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
        let Some(words) = words else {
            return Ok(());
        };
        let end = words.char_indices().nth(WORDS_LIMIT);
        let kept = end.and_then(|(end, _)| words.get(..end));
        // Quoted, so that a heading in these words is no heading of the prompt.
        for (index, line) in lines(kept.unwrap_or(words)).enumerate() {
            let start = if index == 0 { "\n\n" } else { "\n" };
            write!(f, "{start}{}", format!("> {line}").trim_end())?;
        }
        if kept.is_some() {
            write!(f, "\n\nOnly the first {WORDS_LIMIT} characters are here.")?;
        }
        Ok(())
    }
}
