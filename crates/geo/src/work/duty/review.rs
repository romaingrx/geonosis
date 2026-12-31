use std::fmt;

use api::runs::RunResult;
use serde::Deserialize;
use utoipa::ToSchema;

/// The review of one change. The change goes on when it has no blocker.
#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct Review {
    /// What you read and what you could not check, in a few sentences.
    #[schema(min_length = 1)]
    summary: String,
    /// What has to be fixed before the change can go on.
    #[schema(inline)]
    blockers: Vec<Finding>,
    /// Small problems with a real effect.
    #[schema(inline)]
    minor: Vec<Finding>,
}

#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
struct Finding {
    /// The file and the line.
    place: String,
    /// What goes wrong.
    problem: String,
    /// The input or the event that shows it, and the wrong result.
    evidence: String,
}

impl Review {
    pub(super) fn finish(self) -> (RunResult, String) {
        let result = if self.blockers.is_empty() {
            RunResult::Passed
        } else {
            RunResult::Failed
        };
        (result, self.to_string())
    }
}

// The next builder reads only the first part of a long text, so the blockers come first.
impl fmt::Display for Review {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for (heading, findings) in [("Blockers", &self.blockers), ("Minor", &self.minor)] {
            if !findings.is_empty() {
                writeln!(f, "{heading}:\n")?;
                for finding in findings {
                    writeln!(f, "{finding}")?;
                }
                writeln!(f)?;
            }
        }
        f.write_str(&self.summary)
    }
}

impl fmt::Display for Finding {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let Self {
            place,
            problem,
            evidence,
        } = self;
        write!(f, "- {place}: {problem}\n  How to see it: {evidence}")
    }
}
