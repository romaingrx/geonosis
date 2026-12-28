use geo::issues::{ShowError, show};

#[test]
fn prints_an_issue_on_one_line() {
    let input = r#"{"number":1,"title":"Fold constants","state":"plan"}"#;
    let mut output = Vec::new();
    show(input.as_bytes(), &mut output).unwrap();
    assert_eq!(output, b"1 [plan] Fold constants\n");
}

#[test]
fn refuses_an_unknown_state() {
    let input = r#"{"number":1,"title":"Fold constants","state":"done"}"#;
    let result = show(input.as_bytes(), Vec::new());
    assert!(matches!(result, Err(ShowError::Parse(_))));
}
