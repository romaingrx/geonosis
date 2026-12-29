use kernel::reasons::{InvalidReason, Reason};

#[test]
fn a_reason_keeps_its_words_and_is_never_blank() {
    assert_eq!(Reason::parse(" No use\n").unwrap().as_str(), " No use\n");
    for blank in ["", " \t\n"] {
        assert_eq!(Reason::parse(blank), Err(InvalidReason));
    }
}
