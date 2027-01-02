use kernel::reasons::{InvalidReason, Reason};

#[test]
fn a_reason_keeps_its_words_and_is_never_blank() {
    assert_eq!(Reason::parse(" No use\n").unwrap().as_str(), " No use\n");
    for blank in ["", " \t\n", "\u{200B}"] {
        assert_eq!(Reason::parse(blank), Err(InvalidReason::Blank));
    }
    for hidden in ["Yes\0", "Yes\u{200B}", "Yes\u{E0041}"] {
        assert_eq!(Reason::parse(hidden), Err(InvalidReason::HiddenCharacter));
    }
    let longest = "é".repeat(Reason::MAX_CHARACTERS);
    Reason::parse(&longest).unwrap();
    let long = Reason::parse(&format!("{longest}!"));
    assert_eq!(long, Err(InvalidReason::TooLong));
}
