use geo::issues::{ShowError, show};

fn issue(state: &str, title: &str) -> String {
    format!(
        r#"{{"number":1,"product":"poggle","title":"{title}","state":"{state}","owner":"ada"}}"#
    )
}

fn shown(input: &str) -> String {
    let mut output = Vec::new();
    show(input.as_bytes(), &mut output).unwrap();
    String::from_utf8(output).unwrap()
}

#[test]
fn prints_an_issue_on_one_line() {
    for state in ["plan", "build", "prove", "ship", "closed"] {
        assert_eq!(
            shown(&issue(state, "Fold constants")),
            format!("1 [{state}] Fold constants\n")
        );
    }
}

#[test]
fn a_title_cannot_add_a_line_or_command_the_terminal() {
    assert_eq!(
        shown(&issue("plan", r"a\n2 [closed] b\u001b[2J")),
        "1 [plan] a\u{FFFD}2 [closed] b\u{FFFD}[2J\n"
    );
}

#[test]
fn refuses_an_unknown_state() {
    let result = show(issue("done", "Fold constants").as_bytes(), Vec::new());
    assert!(matches!(result, Err(ShowError::Parse(_))));
}
