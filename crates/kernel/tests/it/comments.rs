use kernel::{
    comments::{InvalidRemark, Part, Remark},
    runs::Role::{Builder, Checker, Planner, Reviewer},
};

#[test]
fn only_who_may_read_a_part_reads_what_is_said_about_it() {
    let readers = |part: Part| {
        let agents = [Planner, Checker, Builder, Reviewer].into_iter();
        agents
            .filter(|role| part.is_read_by(*role))
            .collect::<Vec<_>>()
    };
    assert_eq!(readers(Part::Cover), [Planner, Checker, Builder, Reviewer]);
    assert_eq!(readers(Part::MapChange), [Planner, Builder, Reviewer]);
}

#[test]
fn a_remark_keeps_its_words_and_is_never_blank() {
    for words in [" No use\n", "👍"] {
        assert_eq!(Remark::parse(words).unwrap().as_str(), words);
    }
    for blank in ["", " \t\n", "\u{200B}"] {
        assert_eq!(Remark::parse(blank), Err(InvalidRemark::Blank));
    }
    let longest = "é".repeat(Remark::MAX_CHARACTERS);
    assert_eq!(Remark::parse(&longest).unwrap().as_str(), longest);
    assert_eq!(
        Remark::parse(&format!("{longest}é")),
        Err(InvalidRemark::TooLong)
    );
    for hidden in ["Yes\0", "Yes\u{200B}", "Yes\u{E0041}"] {
        assert_eq!(Remark::parse(hidden), Err(InvalidRemark::HiddenCharacter));
    }
}
