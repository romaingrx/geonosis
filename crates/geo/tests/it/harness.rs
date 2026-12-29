use geo::harness::ModelAccess;

#[test]
fn a_printed_access_does_not_show_its_token() {
    let access = ModelAccess::Gateway {
        url: "https://gateway".to_owned(),
        token: "secret-token".to_owned(),
    };
    let printed = format!("{access:?}");
    assert!(printed.contains("https://gateway"));
    assert!(!printed.contains("secret-token"));
}
