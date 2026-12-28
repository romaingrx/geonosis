use kernel::{
    ids::PersonId,
    models::{Credential, CredentialRefused, Machine},
};

const ADA: PersonId = PersonId::new(1);
const BOB: PersonId = PersonId::new(2);

#[test]
fn a_sign_in_serves_only_its_owner_on_their_own_machine() {
    let sign_in = Credential::OwnSignIn { person: ADA };
    assert_eq!(sign_in.check(Machine::Local(ADA)), Ok(()));
    assert_eq!(
        sign_in.check(Machine::Local(BOB)),
        Err(CredentialRefused::SignInOfAnotherPerson)
    );
    assert_eq!(
        sign_in.check(Machine::Pod),
        Err(CredentialRefused::SignInNotLocal)
    );
}

#[test]
fn a_key_of_the_gateway_serves_pods_only() {
    for credential in [
        Credential::ApiKey {
            name: "anthropic".to_owned(),
        },
        Credential::CloudIdentity {
            name: "bedrock".to_owned(),
        },
    ] {
        assert_eq!(credential.check(Machine::Pod), Ok(()));
        assert_eq!(
            credential.check(Machine::Local(ADA)),
            Err(CredentialRefused::GatewayKeyNotInPod)
        );
    }
}
