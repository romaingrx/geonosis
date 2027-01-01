use oauth2::CsrfToken;
use sha2::{Digest as _, Sha256};

/// The secret of a session. It leaves this crate only as the cookie of its browser, so nobody
/// can read, print or save it:
///
/// ```compile_fail,E0624
/// auth::Token::random().into_secret();
/// ```
///
/// ```compile_fail,E0277
/// println!("{}", auth::Token::random());
/// ```
///
/// ```compile_fail,E0277
/// serde_json::to_string(&auth::Token::random());
/// ```
#[derive(Debug)]
pub struct Token(CsrfToken);

/// What a server saves of a [`Token`]. It opens nothing.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TokenHash([u8; 32]);

impl Token {
    const BYTES: u32 = 32;

    /// For a new session.
    #[must_use]
    pub fn random() -> Self {
        Self(CsrfToken::new_random_len(Self::BYTES))
    }

    /// Nobody checked it yet.
    pub(crate) fn presented(text: &str) -> Self {
        Self(CsrfToken::new(text.to_owned()))
    }

    pub(crate) fn into_secret(self) -> String {
        self.0.into_secret()
    }

    #[must_use]
    pub fn hash(&self) -> TokenHash {
        TokenHash(Sha256::digest(self.0.secret()).into())
    }
}

impl TokenHash {
    #[must_use]
    pub const fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }
}
