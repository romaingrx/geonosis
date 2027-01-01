use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};

/// Who is signed in on the web page.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Session {
    pub login: String,
    pub way: SignInWay,
}

/// How this person proved who they are.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum SignInWay {
    /// Everyone who reaches this server is the same person, so nobody can sign out.
    Nothing,
    Github,
}

/// Why nobody is signed in after a visit to GitHub.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum SignInProblem {
    /// Geonosis does not know this account.
    NoAccess,
    Cancelled,
    /// This browser did not ask for it, or too long ago.
    Expired,
    /// GitHub did not answer, or did not say who it is.
    GithubFailed,
}

impl SignInProblem {
    /// As in the address of the sign-in page.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::NoAccess => "no_access",
            Self::Cancelled => "cancelled",
            Self::Expired => "expired",
            Self::GithubFailed => "github_failed",
        }
    }
}

#[derive(Clone, Debug, Deserialize, Serialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct SignInQuery {
    /// The page to open afterwards, such as `/issues/1`. Without it, the first page.
    pub return_to: Option<String>,
}

/// What GitHub adds to the address. It can add more.
#[derive(Clone, Debug, Deserialize, Serialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct GitHubAnswer {
    pub state: Option<String>,
    pub code: Option<String>,
    pub error: Option<String>,
}
