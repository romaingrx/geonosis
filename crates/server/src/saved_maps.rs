//! The newest map of each product, as the web page shows it.

mod routes;
mod service;
mod store;

use api::maps::MapShape;
use kernel::{commits::CommitHash, products::ProductName};
use serde::{Deserialize, Serialize};
use sqlx::types::Json;
use time::OffsetDateTime;

pub(crate) use self::routes::{Contract, routes};
pub use self::service::{SaveError, SavedMaps, save};
use crate::history::{FromTo, Message, Subject};

/// A product that has a map.
struct ListedMap {
    product: ProductName,
    saved_at: OffsetDateTime,
}

/// The newest map of a product, for its page.
struct SavedMap {
    product: ProductName,
    commit: CommitHash,
    shape: Json<MapShape>,
    saved_at: OffsetDateTime,
}

/// The saved map of a product, as the history names it.
#[derive(Clone, Copy, Debug)]
pub struct MapOf<'a>(&'a ProductName);

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum MapFact {
    /// Git keeps the map of each commit.
    #[serde(rename = "map.saved")]
    Saved {
        /// From none for the first map of a product.
        commit: FromTo<Option<String>, String>,
    },
}

impl MapFact {
    fn saved(from: Option<CommitHash>, to: &CommitHash) -> Self {
        Self::Saved {
            commit: FromTo {
                from: from.map(|commit| commit.as_str().to_owned()),
                to: to.as_str().to_owned(),
            },
        }
    }
}

impl Subject for MapOf<'_> {
    type Fact = MapFact;

    const KIND: &'static str = "map";
    const VERSION: i32 = 1;

    fn id(self) -> String {
        self.0.as_str().to_owned()
    }

    fn told(fact: &MapFact) -> Option<Message> {
        match fact {
            MapFact::Saved { .. } => None,
        }
    }
}
