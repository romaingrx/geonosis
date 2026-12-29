use kernel::issues::{InvalidTitle, Title};

#[test]
fn a_title_loses_the_spaces_around_it() {
    let title = Title::parse("  Fold constants\n").unwrap();
    assert_eq!(title.as_str(), "Fold constants");
}

#[test]
fn a_title_that_looks_empty_is_blank() {
    for blank in [
        "",
        " \t\n",
        "\u{200B}\u{FEFF}",
        "\u{200D}",
        "\u{200E}",
        "\u{2060}",
        "\u{FE0F}",
        "\u{AD}",
        "\u{2800}",
        "\u{3164}",
    ] {
        assert_eq!(Title::parse(blank), Err(InvalidTitle::Blank), "{blank:?}");
    }
}

#[test]
fn a_title_has_no_line_break_and_no_hidden_character() {
    for hidden in [
        '\n',
        '\0',
        '\u{1B}',
        '\u{AD}',
        '\u{200B}',
        '\u{2028}',
        '\u{2029}',
        '\u{202A}',
        '\u{202E}',
        '\u{2060}',
        '\u{2066}',
        '\u{2069}',
        '\u{3164}',
        '\u{FE00}',
        '\u{FE0D}',
        '\u{FEFF}',
        '\u{FFF9}',
        '\u{FFFB}',
        '\u{E0000}',
        '\u{E0041}',
        '\u{E007F}',
        '\u{E0100}',
        '\u{E01EF}',
    ] {
        assert_eq!(
            Title::parse(&format!("a{hidden}b")),
            Err(InvalidTitle::HiddenCharacter),
            "{hidden:?}"
        );
    }
}

#[test]
fn a_title_can_hold_the_invisible_characters_that_real_text_needs() {
    for text in [
        "👩\u{200D}💻 pairing",
        "❤\u{FE0F}\u{200D}🔥 and ❤\u{FE0E}",
        "می\u{200C}خواهم",
        "क\u{94D}\u{200D}ष",
        "C++\u{200F} שלום \u{200E}1",
        "تاريخ \u{61C}1-2",
    ] {
        assert_eq!(Title::parse(text).unwrap().as_str(), text);
    }
}

#[test]
fn a_title_is_limited_in_characters_not_bytes() {
    let longest = "é".repeat(Title::MAX_CHARACTERS);
    assert_eq!(Title::parse(&longest).unwrap().as_str(), longest);
    assert_eq!(
        Title::parse(&"é".repeat(Title::MAX_CHARACTERS + 1)),
        Err(InvalidTitle::TooLong)
    );
}
