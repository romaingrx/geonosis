//! The maps that the web page shows.

use api::{
    errors::{ErrorBody, ErrorCode},
    maps::{MapSummary, ProductMap},
    pages::Page,
};
use axum::http::StatusCode;
use kernel::products::ProductName;
use serde_json::{Value, json};
use server::{
    maps::{self, MapError},
    saved_maps,
};
use sqlx::PgPool;

use crate::{
    client::{enroll, get, get_as, member},
    maps::Shop,
    work::commit,
};

async fn save(pool: &PgPool, product: &str, number: u8) {
    let product = ProductName::parse(product).unwrap();
    let map = maps::true_map(&Shop::new().tree()).unwrap();
    saved_maps::save(pool, &product, &commit(number), &map)
        .await
        .unwrap();
}

/// Written out, because the types and the contract would change together.
#[sqlx::test]
async fn a_saved_map_has_these_names(pool: PgPool) {
    save(&pool, "poggle", 1).await;
    let (status, map): (_, Value) = get(&pool, "/api/maps/poggle").await;
    assert_eq!(status, StatusCode::OK);
    let part = |id: &str| {
        let mut parts = map["shape"]["parts"].as_array().unwrap().iter();
        parts.find(|part| part["id"] == id).unwrap()
    };
    assert_eq!(map["product"], "poggle");
    assert_eq!(map["commit"], commit(1).as_str());
    assert_eq!(
        map["shape"]["systems"],
        json!([{"id": "bank", "purpose": "Moves the money"}])
    );
    assert_eq!(
        *part("pay"),
        json!({
            "id": "pay",
            "purpose": "Takes money",
            "owner": "noor",
            "uses": ["price"],
            "calls": ["bank"],
            "promises": [{"id": "once", "text": "Nobody pays twice", "check": null}],
        })
    );
    assert_eq!(
        part("price")["promises"][0]["check"],
        "price::it one_currency"
    );
}

#[sqlx::test]
async fn a_new_map_takes_the_place_of_the_old_one(pool: PgPool) {
    save(&pool, "poggle", 1).await;
    save(&pool, "poggle", 2).await;
    let (_, map): (_, ProductMap) = get(&pool, "/api/maps/poggle").await;
    assert_eq!(map.commit.0, commit(2).as_str());

    let history: Vec<Value> = sqlx::query_scalar(
        "select data from event where type = 'map.saved' and subject = 'map/poggle' order by seq",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        history,
        [
            json!({"commit": {"from": null, "to": commit(1).as_str()}}),
            json!({"commit": {"from": commit(1).as_str(), "to": commit(2).as_str()}}),
        ]
    );
}

#[sqlx::test]
async fn the_maps_come_in_pages_by_name(pool: PgPool) {
    for product in ["poggle", "kiosk", "shop"] {
        save(&pool, product, 1).await;
    }
    let mut path = "/api/maps?limit=2".to_owned();
    let mut names = Vec::new();
    loop {
        let (_, page): (_, Page<MapSummary>) = get(&pool, &path).await;
        names.extend(page.items.into_iter().map(|map| map.product.0));
        let Some(next) = page.next else { break };
        path = format!("/api/maps?limit=2&cursor={next}");
    }
    assert_eq!(names, ["kiosk", "poggle", "shop"]);
}

#[sqlx::test]
async fn a_cursor_that_is_no_product_is_refused(pool: PgPool) {
    let (status, error): (_, ErrorBody) = get(&pool, "/api/maps?cursor=a%00b").await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(error.code, ErrorCode::InvalidRequest);
}

#[sqlx::test]
async fn only_people_of_the_product_see_its_map(pool: PgPool) {
    save(&pool, "kiosk", 1).await;
    save(&pool, "poggle", 1).await;
    let bob = member(&pool, "bob").await;
    let (_, page): (_, Page<MapSummary>) = get_as(&pool, bob, "/api/maps").await;
    let names: Vec<_> = page
        .items
        .iter()
        .map(|map| map.product.0.as_str())
        .collect();
    assert_eq!(names, ["poggle"]);

    let eve = enroll(&pool, "eve").await;
    for (person, product) in [(bob, "kiosk"), (bob, "unknown"), (eve, "poggle")] {
        let path = format!("/api/maps/{product}");
        let (status, error): (_, ErrorBody) = get_as(&pool, person, &path).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert_eq!(error.code, ErrorCode::MapNotFound);
    }
}

#[test]
fn a_map_that_the_code_does_not_follow_is_not_read() {
    let shop = Shop::new().replace("architecture.toml", "uses = [\"price\"]", "uses = []");
    let error = maps::true_map(&shop.tree()).unwrap_err();
    assert!(matches!(error, MapError::Untrue(_)), "{error}");
}
