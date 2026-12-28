use kernel::issues::{GateResult, InvalidTitle, IssueClosed, IssueState, Title};

#[test]
fn passed_gates_move_an_issue_from_plan_to_closed() {
    let mut state = IssueState::Plan;
    for expected in [
        IssueState::Build,
        IssueState::Prove,
        IssueState::Ship,
        IssueState::Closed,
    ] {
        state = state.after(GateResult::Passed).unwrap();
        assert_eq!(state, expected);
    }
}

#[test]
fn a_failed_plan_stays_in_plan() {
    assert_eq!(
        IssueState::Plan.after(GateResult::Failed),
        Ok(IssueState::Plan)
    );
}

#[test]
fn a_failure_after_plan_goes_back_to_build() {
    for state in [IssueState::Build, IssueState::Prove, IssueState::Ship] {
        assert_eq!(state.after(GateResult::Failed), Ok(IssueState::Build));
    }
}

#[test]
fn a_closed_issue_cannot_move() {
    for gate in [GateResult::Passed, GateResult::Failed] {
        assert_eq!(IssueState::Closed.after(gate), Err(IssueClosed));
    }
}

#[test]
fn a_title_loses_the_spaces_around_it() {
    let title = Title::parse("  Fold constants\n").unwrap();
    assert_eq!(title.as_str(), "Fold constants");
}

#[test]
fn a_title_is_one_line_with_text() {
    for blank in ["", " \t\n", "\u{200B}\u{FEFF}"] {
        assert_eq!(Title::parse(blank), Err(InvalidTitle::Blank));
    }
    for hidden in [
        "two\nlines",
        "a\0b",
        "two\u{2028}lines",
        "a\u{202E}b",
        "a\u{E0041}",
    ] {
        assert_eq!(Title::parse(hidden), Err(InvalidTitle::HiddenCharacter));
    }
}

#[test]
fn a_title_can_hold_a_joined_emoji() {
    let text = "👩\u{200D}💻 pairing";
    assert_eq!(Title::parse(text).unwrap().as_str(), text);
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
