use auth::LocalPage;

#[test]
fn a_page_of_another_website_becomes_the_first_page() {
    for text in [
        "https://evil.example",
        "//evil.example/a",
        "/\\evil.example/a",
        "/\t/evil.example",
        "/.//evil.example",
        "\\\\evil.example",
        "javascript:alert(1)",
        "evil",
        "",
    ] {
        assert_eq!(LocalPage::parse(text), LocalPage::default(), "{text:?}");
        let written = serde_json::to_string(text).unwrap();
        let read: LocalPage = serde_json::from_str(&written).unwrap();
        assert_eq!(read, LocalPage::default(), "{text:?}");
    }
}

#[test]
fn a_page_keeps_its_query_and_its_place() {
    let page = LocalPage::parse("/map?product=a%20b&part=x;y#end");
    assert_eq!(page.as_str(), "/map?product=a%20b&part=x;y#end");
}

#[test]
fn a_folder_is_more_than_the_start_of_a_name() {
    for (text, is_outside) in [
        ("/api", false),
        ("/api/session", false),
        ("/api?a=b", false),
        ("/apiary", true),
        ("/a/api", true),
    ] {
        let page = LocalPage::parse(text);
        assert_eq!(page.clone().outside("/api") == page, is_outside, "{text}");
    }
}
