//! Compares what the server really answers with the contract that it publishes.

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};

pub(crate) fn contract() -> Value {
    serde_json::from_str(&server::openapi().unwrap()).unwrap()
}

/// Panics when the contract does not name this status for the endpoint, or when the
/// body has another shape than it says.
pub(crate) fn assert_matches(method: &Method, path: &str, status: StatusCode, body: &Value) {
    let contract = contract();
    let has_no_endpoint = ["unknown_path", "method_not_allowed"]
        .iter()
        .any(|code| body["code"] == *code);
    let schema = if has_no_endpoint {
        Some(json!({"$ref": "#/components/schemas/ErrorBody"}))
    } else {
        answer(&contract, method, path, status)
    };
    let problem = schema.map_or_else(
        || Err("the contract does not name it".to_owned()),
        |schema| check(&contract, &schema, body),
    );
    assert_eq!(problem, Ok(()), "{method} {path} answered {status}: {body}");
}

/// The schema of this answer.
fn answer(contract: &Value, method: &Method, path: &str, status: StatusCode) -> Option<Value> {
    let path = path.split('?').next()?;
    let is_same = |template: &str| {
        template.split('/').count() == path.split('/').count()
            && template
                .split('/')
                .zip(path.split('/'))
                .all(|(expected, found)| expected == found || expected.starts_with('{'))
    };
    let (_, item) = contract["paths"]
        .as_object()?
        .iter()
        .find(|(template, _)| is_same(template))?;
    let answer = item
        .get(method.as_str().to_lowercase())?
        .get("responses")?
        .get(status.as_str())?;
    let schema = answer.pointer("/content/application~1json/schema");
    Some(schema.cloned().unwrap_or_else(|| json!({"type": "null"})))
}

/// The part of JSON Schema that the contract uses for answers.
fn check(contract: &Value, schema: &Value, value: &Value) -> Result<(), String> {
    if let Some(name) = schema["$ref"].as_str() {
        let target = contract
            .pointer(name.trim_start_matches('#'))
            .ok_or_else(|| format!("{name} leads nowhere"))?;
        return check(contract, target, value);
    }
    if let Some(options) = schema["oneOf"].as_array() {
        let is_one = options
            .iter()
            .any(|option| check(contract, option, value).is_ok());
        return if is_one {
            Ok(())
        } else {
            Err(format!("{value} matches no option"))
        };
    }
    for unknown in ["allOf", "anyOf"] {
        if schema.get(unknown).is_some() {
            return Err(format!("this test cannot read {unknown} yet"));
        }
    }
    let kind = match value {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(_) => "integer",
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    };
    let types = &schema["type"];
    if types != kind
        && !types
            .as_array()
            .is_some_and(|all| all.contains(&json!(kind)))
    {
        return Err(format!("{value} is not {types}"));
    }
    if let Some(names) = schema["enum"].as_array()
        && !names.contains(value)
    {
        return Err(format!("{value} is not one of {names:?}"));
    }
    if let Some(items) = value.as_array() {
        return items
            .iter()
            .try_for_each(|item| check(contract, &schema["items"], item));
    }
    let Some(fields) = value.as_object() else {
        return Ok(());
    };
    let required = schema["required"].as_array().into_iter().flatten();
    for name in required.filter_map(Value::as_str) {
        if !fields.contains_key(name) {
            return Err(format!("{name} is missing"));
        }
    }
    fields.iter().try_for_each(|(name, field)| {
        let expected = schema["properties"]
            .get(name)
            .ok_or_else(|| format!("{name} is not in the contract"))?;
        check(contract, expected, field).map_err(|problem| format!("{name}: {problem}"))
    })
}

#[test]
fn an_answer_with_another_shape_is_noticed() {
    let issue = json!({
        "number": 1, "product": "poggle", "title": "Any", "state": "plan", "owner": "ada",
        "goal": null,
    });
    let contract = contract();
    let schema = json!({"$ref": "#/components/schemas/Issue"});
    assert_eq!(check(&contract, &schema, &issue), Ok(()));
    for (field, wrong) in [
        ("number", json!("1")),
        ("state", json!("done")),
        ("goal", json!("2")),
        ("extra", json!(1)),
    ] {
        let mut changed = issue.clone();
        changed[field] = wrong;
        assert!(check(&contract, &schema, &changed).is_err(), "{field}");
    }
    let mut incomplete = issue;
    incomplete.as_object_mut().unwrap().remove("owner");
    assert!(check(&contract, &schema, &incomplete).is_err());
}
