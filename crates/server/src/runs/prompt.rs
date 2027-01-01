//! The words with which core tells an agent what to do. Only `geo` knows the harness that
//! reads them.

use std::fmt;

use api::goals::Criterion;

mod build;
mod checks;
mod plan;
mod review;
mod wanted;

pub(super) use self::{
    build::BuildBrief,
    checks::{ChecksBrief, Weak},
    plan::PlanBrief,
    review::ReviewBrief,
    wanted::Wanted,
};
use crate::{decisions::Earlier, goals::Goal};

type Section = (&'static str, String);

fn goal_sections(goal: &Goal) -> [Section; 3] {
    [
        ("The goal", goal.text.outcome.clone()),
        ("Why", goal.text.why.clone()),
        ("What others can call or see", goal.text.interface.clone()),
    ]
}

/// Only for a job that has the tool, see `Duty` in `geo`.
const ASKING: &str = "\
- Decide yourself what you can, and say what you decided. When only a person can know it, such as
  what they want, ask them with the tool `ask`. No answer comes while you work. Do what does not
  depend on it, then end as usual. The answer starts this job again.
";

fn earlier_section(earlier: &[Earlier]) -> Section {
    let told = earlier.iter().map(|one| {
        let Earlier {
            question,
            summary,
            answer,
            reason,
        } = one;
        let done = summary.as_ref().map_or_else(String::new, |summary| {
            format!("What that run did:\n\n{}\n\n", Quoted(summary))
        });
        let why = reason.as_ref().map_or_else(String::new, |reason| {
            format!("\n\nThey added:\n\n{}", Quoted(reason))
        });
        format!(
            "An earlier run asked:\n\n{}\n\n{done}A person answered:\n\n{}{why}",
            Quoted(question),
            Quoted(answer.as_str()),
        )
    });
    (
        "What a person answered",
        told.collect::<Vec<_>>().join("\n\n"),
    )
}

fn named(criterion: &Criterion) -> String {
    format!(
        "- `{}`, revision {}: {}\n  How to see it: {}",
        criterion.id, criterion.revision, criterion.text, criterion.check
    )
}

// A harness reads some first characters as a command, so the words of a person never come first.
fn join(rules: &str, sections: Vec<Section>) -> String {
    sections
        .into_iter()
        .filter(|(_, text)| !text.is_empty())
        .fold(rules.to_owned(), |prompt, (heading, text)| {
            format!("{prompt}\n# {heading}\n\n{text}\n")
        })
}

/// Keeps the prompt short enough for a model.
const WORDS_LIMIT: usize = 10_000;

/// Splits also where only some readers see a new line, which [`str::lines`] does not.
fn lines(text: &str) -> impl Iterator<Item = &str> {
    const BREAKS: [char; 6] = ['\r', '\u{B}', '\u{C}', '\u{85}', '\u{2028}', '\u{2029}'];
    text.lines().flat_map(|line| line.split(BREAKS))
}

/// The words of somebody, so that a heading in them is no heading of the prompt.
struct Quoted<'a>(&'a str);

impl fmt::Display for Quoted<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let Self(words) = self;
        let end = words.char_indices().nth(WORDS_LIMIT);
        let kept = end.and_then(|(end, _)| words.get(..end));
        for (index, line) in lines(kept.unwrap_or(words)).enumerate() {
            let start = if index == 0 { "" } else { "\n" };
            write!(f, "{start}{}", format!("> {line}").trim_end())?;
        }
        if kept.is_some() {
            write!(f, "\n\nOnly the first {WORDS_LIMIT} characters are here.")?;
        }
        Ok(())
    }
}
