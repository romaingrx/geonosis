use alloc::string::String;

use thiserror::Error;

use crate::ids::PersonId;

/// How a run proves to a model provider that it may use a model. A provider is a
/// name in a profile file, so a new one adds no case here.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Credential {
    /// The gateway holds the key and adds it on the way out.
    ApiKey { name: String },
    /// The gateway signs with an identity of a cloud provider, such as an AWS role.
    CloudIdentity { name: String },
    /// The harness uses the sign-in of this person, on their own machine. Geonosis
    /// never holds it: providers do not let a product store or pass on a sign-in.
    OwnSignIn { person: PersonId },
}

/// Where a harness runs.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Machine {
    Pod,
    /// This person's own machine.
    Local(PersonId),
}

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum CredentialRefused {
    #[error("a pod never uses the sign-in of a person")]
    SignInNotLocal,
    #[error("a sign-in serves only the runs of its owner")]
    SignInOfAnotherPerson,
    #[error("a key of the gateway never leaves the gateway, so only a pod can use it")]
    GatewayKeyNotInPod,
}

impl Credential {
    /// # Errors
    ///
    /// Returns an error when the credential would leave the place that holds it.
    pub fn check(&self, machine: Machine) -> Result<(), CredentialRefused> {
        match (self, machine) {
            (Self::ApiKey { .. } | Self::CloudIdentity { .. }, Machine::Pod) => Ok(()),
            (Self::ApiKey { .. } | Self::CloudIdentity { .. }, Machine::Local(_)) => {
                Err(CredentialRefused::GatewayKeyNotInPod)
            }
            (Self::OwnSignIn { .. }, Machine::Pod) => Err(CredentialRefused::SignInNotLocal),
            (Self::OwnSignIn { person }, Machine::Local(owner)) if *person == owner => Ok(()),
            (Self::OwnSignIn { .. }, Machine::Local(_)) => {
                Err(CredentialRefused::SignInOfAnotherPerson)
            }
        }
    }
}
