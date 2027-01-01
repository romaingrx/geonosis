use api::{
    maps::{MapDifference, version},
    runs::RunResult,
};
use serde_json::json;

#[test]
fn the_order_of_the_differences_does_not_change_what_was_approved() {
    let part = |name: &str| MapDifference::PartAdded {
        part: name.to_owned(),
    };
    let link = MapDifference::LinkAdded {
        from: "types".to_owned(),
        to: "syntax".to_owned(),
    };
    let planned = version(&[part("types"), link.clone(), part("syntax")]).unwrap();
    let found = version(&[link, part("syntax"), part("types"), part("types")]).unwrap();
    assert_eq!(planned, found);
    assert_ne!(planned, version(&[part("types")]).unwrap());
    assert_eq!(version(&[]).unwrap(), None);
}

/// Two commits never show it, so the change could not keep to such a plan.
#[test]
fn a_plan_cannot_name_a_change_of_an_interface() {
    let plan = |kind: &str| {
        serde_json::from_value::<RunResult>(json!({
            "kind": "planned",
            "covers": [],
            "repos": [],
            "map_change": [{"kind": kind, "part": "types"}],
            "blocked_by": [],
        }))
    };
    assert!(plan("part_added").is_ok());
    let error = plan("interface_changed").unwrap_err().to_string();
    assert!(
        error.contains("unknown variant `interface_changed`"),
        "{error}"
    );
}
