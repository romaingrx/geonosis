use api::maps::{MapDifference, version};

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
