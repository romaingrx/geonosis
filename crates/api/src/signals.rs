use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

/// What can have changed. It never says how, so a page reads it again as usual.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Signal {
    /// The stream starts, or it missed something.
    Anything,
    /// Anything but the words and the code of an agent, such as an issue or a message.
    Saved,
    /// What an agent said.
    Conversation { run: Uuid },
    /// What a build changed, or how current it is.
    Code { run: Uuid },
}
