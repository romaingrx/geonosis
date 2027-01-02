use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use kernel::{
    comments::{CONTEXT_LIMIT, QUOTE_LIMIT, Remark},
    issues::Title,
    messages::Words,
    products::ProductName,
    reasons::Reason,
};
use serde_json::{Value, json};
use server::decisions::{Choice, RunQuestion};
use sqlx::{PgPool, types::Uuid};
use tower::ServiceExt as _;

use crate::{
    client::{ada, people_app, send},
    contract::contract,
    tokens::pods_app,
};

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
fn the_contract_and_the_kernel_agree_on_the_longest_texts() {
    let title = &contract()["components"]["schemas"]["NewIssue"]["properties"]["title"];
    assert_eq!(title["maxLength"], json!(Title::MAX_CHARACTERS));
    let product = &contract()["components"]["schemas"]["ProductName"];
    assert_eq!(product["maxLength"], json!(ProductName::MAX_CHARACTERS));
    let remark = &contract()["components"]["schemas"]["NewComment"]["properties"]["text"];
    assert_eq!(remark["maxLength"], json!(Remark::MAX_CHARACTERS));
    let message = &contract()["components"]["schemas"]["NewMessage"]["properties"]["text"];
    assert_eq!(message["maxLength"], json!(Words::MAX_CHARACTERS));
    let answer = &contract()["components"]["schemas"]["NewAnswer"]["properties"];
    assert_eq!(answer["option"]["maxLength"], json!(Choice::MAX_CHARACTERS));
    assert_eq!(answer["reason"]["maxLength"], json!(Reason::MAX_CHARACTERS));
    let question = &contract()["components"]["schemas"]["NewQuestion"]["properties"];
    assert_eq!(
        question["question"]["maxLength"],
        json!(RunQuestion::MAX_CHARACTERS)
    );
    assert_eq!(
        question["suggestions"]["maxItems"],
        json!(RunQuestion::MAX_SUGGESTIONS)
    );
    let quote = &contract()["components"]["schemas"]["TextQuote"]["properties"];
    let limits = [QUOTE_LIMIT, CONTEXT_LIMIT, CONTEXT_LIMIT].map(|limit| json!(limit));
    assert_eq!(
        ["exact", "prefix", "suffix"].map(|field| quote[field]["maxLength"].clone()),
        limits
    );
}

#[test]
fn every_endpoint_names_the_usual_errors() {
    let contract = contract();
    let paths = contract["paths"].as_object().unwrap();
    for endpoint in paths
        .values()
        .flat_map(|path| path.as_object().unwrap().values())
    {
        for status in ["400", "500"] {
            let schema = &endpoint["responses"][status]["content"]["application/json"]["schema"];
            assert_eq!(schema["$ref"], json!("#/components/schemas/ErrorBody"));
        }
    }
}

fn endpoints(contract: &Value) -> Vec<(String, String)> {
    let paths = contract["paths"].as_object().unwrap();
    let methods =
        |path: &Value| -> Vec<String> { path.as_object().unwrap().keys().cloned().collect() };
    paths
        .iter()
        .flat_map(|(path, item)| {
            methods(item)
                .into_iter()
                .map(|method| (path.clone(), method))
        })
        .collect()
}

#[sqlx::test]
async fn the_server_has_every_endpoint_of_the_contract(pool: PgPool) {
    for (path, method) in endpoints(&contract()) {
        let sides = [
            people_app(pool.clone(), ada(&pool).await),
            pods_app(pool.clone()),
        ];
        let mut is_served = false;
        for app in sides {
            let request = Request::builder()
                .method(method.to_uppercase().as_str())
                .uri(
                    path.replace("{number}", "1")
                        .replace("{id}", &Uuid::nil().to_string()),
                )
                .body(Body::empty())
                .unwrap();
            if path == "/api/signals" {
                let Ok(response) = app.oneshot(request).await;
                // It has no end to wait for.
                is_served |= response.status() == StatusCode::OK;
                continue;
            }
            let (_, body): (_, Value) = send(app, request).await;
            let code = body["code"].as_str().unwrap_or_default();
            is_served |= !["unknown_path", "method_not_allowed"].contains(&code);
        }
        assert!(is_served, "nobody serves {method} {path}");
    }
}

#[test]
fn every_name_in_the_contract_leads_to_a_schema() {
    let contract = contract();
    let schemas = contract["components"]["schemas"].as_object().unwrap();
    let text = contract.to_string();
    for reference in text.split("#/components/schemas/").skip(1) {
        let name = reference.split('"').next().unwrap();
        assert!(schemas.contains_key(name), "{name}");
    }
    let items = &contract["components"]["schemas"]["Page_Issue"]["properties"]["items"]["items"];
    assert_eq!(items["$ref"], json!("#/components/schemas/Issue"));
}
