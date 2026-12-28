use serde::{Deserialize, Serialize};
use utoipa::{
    IntoParams, ToSchema,
    openapi::{Ref, schema::Array},
};

/// Which part of a list to return. It allows unknown fields, so that an endpoint can read
/// its filters with a second query type, which must allow them too.
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Eq, Serialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct PageQuery {
    /// The `next` of the page before. Without it, the list starts at its beginning.
    pub cursor: Option<String>,
    /// How many items to return. Without it, 50.
    #[param(minimum = 1, maximum = 100)]
    pub limit: Option<u16>,
}

impl PageQuery {
    pub const DEFAULT_LIMIT: u16 = 50;
    pub const MAX_LIMIT: u16 = 100;
}

/// One part of a list.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Page<T> {
    #[schema(schema_with = named::<T>)]
    pub items: Vec<T>,
    /// The cursor of the next page. The last page has none.
    #[schema(required)]
    pub next: Option<String>,
}

/// Names the type of the items. Without it, each list would hold a copy of the type,
/// and the web client a second one without a name.
fn named<T: ToSchema>() -> Array {
    Array::new(Ref::from_schema_name(T::name()))
}
