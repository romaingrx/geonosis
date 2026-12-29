use kernel::commits::{CommitHash, InvalidCommitHash};

#[test]
fn a_commit_is_a_full_hash() {
    for pairs in [20, 32] {
        let hash = "a1".repeat(pairs);
        assert_eq!(CommitHash::parse(&hash).unwrap().as_str(), hash);
    }
    for wrong in ["", "03cba88", &"A1".repeat(20), &"g1".repeat(20)] {
        assert_eq!(CommitHash::parse(wrong), Err(InvalidCommitHash));
    }
}
