use std::collections::BTreeSet;

use kernel::criteria::{Covered, unproven};

fn criterion(id: &str, revision: u32) -> Covered {
    Covered::Criterion {
        id: id.to_owned(),
        revision,
    }
}

#[test]
fn a_new_meaning_makes_only_its_own_proof_stale() {
    let proven = BTreeSet::from([criterion("sums", 1), criterion("zero", 1)]);
    assert_eq!(unproven(&proven, &proven), BTreeSet::new());

    let needed = BTreeSet::from([criterion("sums", 2), criterion("zero", 1)]);
    assert_eq!(
        unproven(&needed, &proven),
        BTreeSet::from([criterion("sums", 2)])
    );
}

#[test]
fn a_promise_that_says_something_else_needs_a_new_proof() {
    let promise = |text: &str| {
        BTreeSet::from([Covered::Promise {
            id: "same-result".to_owned(),
            text: text.to_owned(),
        }])
    };
    let needed = promise("Programs print the same result, also for very large sums");
    assert_eq!(
        unproven(&needed, &promise("Programs print the same result")),
        needed
    );
}
