use std::collections::BTreeSet;

use kernel::{
    approvals::{Answer, Answered, Owners, Version},
    ids::PersonId,
};

const ADA: PersonId = PersonId::new(1);
const BOB: PersonId = PersonId::new(2);

fn version(text: &str) -> Version {
    Version::new(text.to_owned())
}

fn answered(owner: PersonId, text: &str, answer: Answer) -> Answered {
    Answered {
        owner,
        version: version(text),
        answer,
    }
}

#[test]
fn a_version_keeps_the_text_that_was_approved() {
    assert_eq!(version("goal").as_str(), "goal");
}

#[test]
fn a_change_after_the_yes_needs_a_new_one() {
    let owners = Owners::new(ADA, []);
    let yes = [answered(ADA, "syntax -> types", Answer::Yes)];
    assert_eq!(
        owners.unapproved(&version("syntax -> types"), &yes),
        BTreeSet::new()
    );
    assert_eq!(
        owners.unapproved(&version("syntax -> output"), &yes),
        BTreeSet::from([ADA])
    );
}

#[test]
fn one_yes_does_not_count_for_two_owners() {
    let owners = Owners::new(ADA, [BOB]);
    let mut answers = vec![answered(BOB, "map", Answer::Yes)];
    assert_eq!(
        owners.unapproved(&version("map"), &answers),
        BTreeSet::from([ADA])
    );

    answers.push(answered(ADA, "map", Answer::Yes));
    assert_eq!(
        owners.unapproved(&version("map"), &answers),
        BTreeSet::new()
    );
}

#[test]
fn the_newest_answer_about_a_version_counts() {
    let owners = Owners::new(ADA, []);
    let mut answers = vec![answered(ADA, "map", Answer::Yes)];
    answers.push(answered(ADA, "map", Answer::No));
    assert_eq!(
        owners.unapproved(&version("map"), &answers),
        BTreeSet::from([ADA])
    );

    answers.push(answered(ADA, "another map", Answer::Yes));
    assert_eq!(
        owners.unapproved(&version("map"), &answers),
        BTreeSet::from([ADA])
    );
}

#[test]
fn only_a_no_from_an_owner_refuses() {
    let owners = Owners::new(ADA, []);
    let refused = |owner| owners.refused(&version("map"), &[answered(owner, "map", Answer::No)]);
    assert!(refused(ADA));
    assert!(!refused(BOB));
}
