//! The harnesses whose conversations core can translate.

use api::{atif::AtifRecord, runs::KeptPiece};
use serde::Deserialize;

use super::claude_code::ClaudeCode;

/// Those that `geo` can start.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum Harness {
    ClaudeCode,
}

/// Turns what a harness saved into ATIF.
pub(super) enum Translator {
    ClaudeCode(ClaudeCode),
}

impl Harness {
    const ALL: [Self; 1] = [Self::ClaudeCode];

    pub(crate) const fn name(self) -> &'static str {
        match self {
            Self::ClaudeCode => "claude-code",
        }
    }

    pub(crate) fn find(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|harness| harness.name() == name)
    }

    /// Rises with each change of what its translator gives, so that core translates again.
    pub(super) const fn version(self) -> u16 {
        match self {
            Self::ClaudeCode => 1,
        }
    }

    pub(super) fn translator(self) -> Translator {
        match self {
            Self::ClaudeCode => Translator::ClaudeCode(ClaudeCode::default()),
        }
    }
}

impl Translator {
    /// The records for this piece. They depend only on the pieces until now, because core gives
    /// them again after a restart.
    pub(super) fn take(&mut self, piece: KeptPiece) -> Vec<AtifRecord> {
        match self {
            Self::ClaudeCode(translator) => translator.take(piece),
        }
    }
}
