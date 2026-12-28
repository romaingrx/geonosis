use kernel::products::{InvalidProductName, ProductName};

#[test]
fn a_product_name_can_be_a_folder() {
    for name in [
        "poggle",
        "a",
        "shop-2",
        &"a".repeat(ProductName::MAX_CHARACTERS),
    ] {
        assert_eq!(ProductName::parse(name).unwrap().as_str(), name);
    }
    let too_long = "a".repeat(ProductName::MAX_CHARACTERS + 1);
    for wrong in [
        "", "Shop", "a b", "../a", "-a", "a-", "a--b", "é", &too_long,
    ] {
        assert_eq!(ProductName::parse(wrong), Err(InvalidProductName));
    }
}
