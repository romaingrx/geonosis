use std::iter;

use kernel::{
    characters::is_blank,
    issues::{InvalidTitle, Title},
};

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

#[test]
fn a_longer_text_becomes_one_line() {
    let title = |text: &str| Title::from_prose(text).unwrap();
    assert_eq!(title(" Fold\n\tconstants \n").as_str(), "Fold constants");
    let longest = "é".repeat(Title::MAX_CHARACTERS);
    assert_eq!(title(&longest).as_str(), longest);
    let cut = format!("{}…", "é".repeat(Title::MAX_CHARACTERS - 1));
    assert_eq!(title(&format!("{longest}é")).as_str(), cut);
}

#[test]
fn every_text_that_a_person_can_read_becomes_a_title() {
    let letters = [
        'a', 'é', ' ', '\n', '\t', '\u{A0}', '\u{200D}', '\u{2800}', '👩', 'ש',
    ];
    // Knuth's multiplier, so each run tries the same texts.
    let mut random: u64 = 1;
    for length in 0..2_000 {
        let text: String = iter::repeat_with(|| {
            random = random
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1);
            letters[usize::from(random.to_be_bytes()[0]) % letters.len()]
        })
        .take(length % 500)
        .collect();
        let title = Title::from_prose(&text);
        assert_eq!(title.is_err(), is_blank(&text), "{text:?}");
        if let Ok(title) = title {
            assert_eq!(Title::parse(title.as_str()), Ok(title), "{text:?}");
        }
    }
}
