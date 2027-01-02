//! The words with which core tells an agent what to do. Only `geo` knows the harness that
//! reads them.

use std::fmt;

use api::goals::Criterion;
use kernel::{
    comments::{QUOTE_LIMIT, Remark},
    messages::Words,
    reasons::Reason,
};

mod build;
mod checks;
mod comments;
mod description;
mod plan;
mod review;
mod steering;
mod wanted;

pub(crate) use self::steering::steering;
pub(super) use self::{
    build::BuildBrief,
    checks::{ChecksBrief, Weak},
    comments::comments_section,
    description::description_section,
    plan::PlanBrief,
    review::ReviewBrief,
    wanted::Wanted,
};
use crate::{
    decisions::{Choice, Earlier},
    goals::Goal,
};

pub(super) type Section = (&'static str, String);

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
    let told: Vec<_> = earlier
        .chunk_by(|one, next| one.run == next.run)
        .map(answered_run)
        .collect();
    ("What a person answered", told.join("\n\n"))
}

/// All questions of one run, with what it did once.
fn answered_run(asked: &[Earlier]) -> String {
    let done = asked.first().and_then(|one| one.summary.as_ref());
    let done = done.map(|summary| format!("What that run did:\n\n{}", Quoted(summary)));
    let answers = asked.iter().map(|one| {
        let why = one.reason.as_ref().map_or_else(String::new, |reason| {
            format!("\n\nThey added:\n\n{}", Quoted(reason))
        });
        format!(
            "An earlier run asked:\n\n{}\n\nA person answered:\n\n{}{why}",
            Quoted(&one.question),
            Quoted(one.answer.as_str()),
        )
    });
    answers.chain(done).collect::<Vec<_>>().join("\n\n")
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
const _: () = assert!(
    Remark::MAX_CHARACTERS <= WORDS_LIMIT
        && QUOTE_LIMIT <= WORDS_LIMIT
        && Words::MAX_CHARACTERS <= WORDS_LIMIT
        && Choice::MAX_CHARACTERS <= WORDS_LIMIT
        && Reason::MAX_CHARACTERS <= WORDS_LIMIT,
    "nothing that a person says to an agent is cut"
);

/// Splits also where only some readers see a new line, which [`str::lines`] does not.
fn lines(text: &str) -> impl Iterator<Item = &str> {
    const BREAKS: [char; 6] = ['\r', '\u{B}', '\u{C}', '\u{85}', '\u{2028}', '\u{2029}'];
    text.lines().flat_map(|line| line.split(BREAKS))
}

/// The words of somebody, so that a heading in them is no heading of the prompt.
struct WholeQuote<'a>(&'a str);

impl fmt::Display for WholeQuote<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for (index, line) in lines(self.0).enumerate() {
            let start = if index == 0 { "" } else { "\n" };
            write!(f, "{start}{}", format!("> {line}").trim_end())?;
        }
        Ok(())
    }
}

/// A [`WholeQuote`] of the first words.
struct Quoted<'a>(&'a str);

impl fmt::Display for Quoted<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let Self(words) = self;
        let end = words.char_indices().nth(WORDS_LIMIT);
        let kept = end.and_then(|(end, _)| words.get(..end));
        write!(f, "{}", WholeQuote(kept.unwrap_or(words)))?;
        if kept.is_some() {
            write!(f, "\n\nOnly the first {WORDS_LIMIT} characters are here.")?;
        }
        Ok(())
    }
}
