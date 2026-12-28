use kernel::issues::Title;
use serde_json::{Value, json};

fn contract() -> Value {
    serde_json::from_str(&server::openapi().unwrap()).unwrap()
}

#[test]
fn the_contract_names_the_product_and_no_person() {
    let contract = contract();
    assert_eq!(contract["info"]["title"], "Geonosis");
    assert_eq!(contract["info"]["contact"], Value::Null);
    assert!(!contract.to_string().contains('@'));
}

#[test]
fn the_contract_has_the_issue_endpoints_under_api() {
    let paths = &contract()["paths"];
    assert_eq!(
        paths["/api/issues"]["post"]["operationId"],
        json!("create_issue")
    );
    assert_eq!(
        paths["/api/issues/{number}"]["get"]["operationId"],
        json!("get_issue")
    );
}

#[test]
fn the_contract_and_the_kernel_agree_on_the_longest_title() {
    let title = &contract()["components"]["schemas"]["NewIssue"]["properties"]["title"];
    assert_eq!(title["maxLength"], json!(Title::MAX_CHARACTERS));
}
