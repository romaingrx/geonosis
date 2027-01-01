use std::collections::BTreeMap;

use serde::Serialize;

use crate::harness::program::print_token;

/// They win over the settings of the repo, but only where they name the same thing. An honest
/// repo works with them. What holds a hostile one back is the network of the pod.
///
/// See <https://code.claude.com/docs/en/settings>.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Settings<'a> {
    /// A shell runs it, again after each refusal of the gateway.
    api_key_helper: String,
    /// Otherwise a skill, an outage or a flagged message can bring in another model. The
    /// repo can still add one here, which the gateway refuses.
    available_models: [&'a str; 1],
    switch_models_on_flag: bool,
    env: BTreeMap<&'static str, &'a str>,
}

const ENVIRONMENT: [(&str, &str); 15] = [
    // Both would come before the token of the run.
    ("ANTHROPIC_API_KEY", ""),
    ("ANTHROPIC_AUTH_TOKEN", ""),
    // Other ways to a model.
    ("CLAUDE_CODE_USE_ANTHROPIC_AWS", ""),
    ("CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD", ""),
    ("CLAUDE_CODE_USE_BEDROCK", ""),
    ("CLAUDE_CODE_USE_FOUNDRY", ""),
    ("CLAUDE_CODE_USE_MANTLE", ""),
    ("CLAUDE_CODE_USE_VERTEX", ""),
    ("NO_PROXY", "*"),
    ("no_proxy", "*"),
    ("CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK", "1"),
    ("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "1"),
    // Otherwise more can come after the last message.
    ("CLAUDE_CODE_DISABLE_BACKGROUND_TASKS", "1"),
    // Otherwise it saves no conversation.
    ("CLAUDE_CODE_SKIP_PROMPT_HISTORY", ""),
    // The gateway refuses a tool that comes in later.
    ("ENABLE_TOOL_SEARCH", "false"),
];

impl<'a> Settings<'a> {
    pub(super) fn new(model: &'a str, gateway: &'a str) -> Self {
        let mut env = BTreeMap::from(ENVIRONMENT);
        env.insert("ANTHROPIC_BASE_URL", gateway);
        // The model for small tasks.
        env.insert("ANTHROPIC_DEFAULT_HAIKU_MODEL", model);
        Self {
            api_key_helper: print_token(),
            available_models: [model],
            switch_models_on_flag: false,
            env,
        }
    }
}
