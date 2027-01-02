use kernel::messages::{InvalidWords, Words};

#[test]
fn a_message_keeps_its_words_and_a_person_sees_all_of_them() {
    for words in ["/clear", " Leave powers out\n", "👍"] {
        assert_eq!(Words::parse(words).unwrap().as_str(), words);
    }
    for blank in ["", " \t\n", "\u{200B}"] {
        assert_eq!(Words::parse(blank), Err(InvalidWords::Blank));
    }
    let longest = "é".repeat(4_000);
    assert_eq!(Words::parse(&longest).unwrap().as_str(), longest);
    let longer = format!("{longest}é");
    assert_eq!(Words::parse(&longer), Err(InvalidWords::TooLong));
    for hidden in ["Yes\0", "Yes\u{200B}", "Yes\u{E0041}"] {
        assert_eq!(Words::parse(hidden), Err(InvalidWords::HiddenCharacter));
    }
}
