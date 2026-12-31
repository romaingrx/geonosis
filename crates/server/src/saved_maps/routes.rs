use api::{
    commits::CommitHash as WireCommit,
    errors::{ErrorBody, ErrorCode},
    maps::{MapSummary, ProductMap},
    pages::{Page, PageQuery},
    products as product_wire,
    times::Timestamp,
};
use axum::{Router, routing::get};
use kernel::products::ProductName;
use utoipa::OpenApi;

use super::{
    ListedMap, SavedMap,
    service::{ReadError, SavedMaps},
};
use crate::{
    http::{Failure, Json, Path, Query, UsualErrors},
    pages::Slice,
    state::{Depends, People},
};

#[derive(OpenApi)]
#[openapi(paths(list_maps, get_map))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<People> {
    Router::new()
        .route("/maps", get(list_maps))
        .route("/maps/{product}", get(get_map))
}

/// List the products that have a map, in the order of their names.
#[utoipa::path(
    get,
    path = "/maps",
    tag = "maps",
    params(PageQuery),
    responses((status = OK, body = Page<MapSummary>), UsualErrors),
)]
async fn list_maps(
    Depends(maps): Depends<SavedMaps>,
    Query(query): Query<PageQuery>,
) -> Result<Json<Page<MapSummary>>, Failure> {
    let slice = Slice::try_from(query)?;
    let found = maps.list(&slice).await?;
    Ok(Json(
        slice.page(found, |map: &ListedMap| map.product.clone()),
    ))
}

/// Get the newest map of one product.
#[utoipa::path(
    get,
    path = "/maps/{product}",
    tag = "maps",
    params(("product" = product_wire::ProductName, Path)),
    responses(
        (status = OK, body = ProductMap),
        (status = NOT_FOUND, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn get_map(
    Depends(maps): Depends<SavedMaps>,
    Path(product): Path<String>,
) -> Result<Json<ProductMap>, Failure> {
    let product = ProductName::parse(&product)?;
    Ok(Json(maps.get(&product).await?.into()))
}

impl From<ReadError> for Failure {
    fn from(error: ReadError) -> Self {
        let code = match error {
            ReadError::NotFound => ErrorCode::MapNotFound,
            ReadError::NotAllowed(_) => ErrorCode::NotAllowed,
            ReadError::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}

impl From<SavedMap> for ProductMap {
    fn from(map: SavedMap) -> Self {
        Self {
            product: product_wire::ProductName(map.product.as_str().to_owned()),
            commit: WireCommit(map.commit.as_str().to_owned()),
            saved_at: Timestamp(map.saved_at),
            shape: map.shape.0,
        }
    }
}

impl From<ListedMap> for MapSummary {
    fn from(map: ListedMap) -> Self {
        Self {
            product: product_wire::ProductName(map.product.as_str().to_owned()),
            saved_at: Timestamp(map.saved_at),
        }
    }
}
