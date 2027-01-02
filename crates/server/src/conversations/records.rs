//! The records that are no events.

use api::atif::{AtifDocument, AtifExtension, AtifMeta, AtifRecord, AtifVersion, Object};
use serde::Serialize;
use serde_json::json;

use super::harness::Harness;

/// What core says itself, and not a harness.
const CORE: &str = "https://github.com/romaingrx/geonosis";

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum Kind {
    /// The harness wrote it for itself.
    Bookkeeping,
    Unknown,
    /// Core cannot read it any more.
    Broken,
    /// Nothing is missing before it, and nothing comes after it.
    End,
}

pub(super) fn meta(harness: Harness) -> AtifRecord {
    let made_by = json!({"harness": harness.name(), "translator": harness.version()});
    AtifRecord::Meta {
        meta: AtifMeta {
            schema_version: AtifVersion::V2_0,
            document_type: AtifDocument::Events,
            extensions: Object::from_iter([(CORE.to_owned(), made_by)]),
        },
    }
}

pub(super) fn broken() -> AtifRecord {
    extra(CORE, None, Kind::Broken, Object::new())
}

pub(super) fn end() -> AtifRecord {
    extra(CORE, None, Kind::End, Object::new())
}

pub(super) fn extra(
    namespace: &str,
    trajectory_id: Option<String>,
    kind: Kind,
    mut data: Object,
) -> AtifRecord {
    data.insert("kind".to_owned(), json!(kind));
    AtifRecord::Extra {
        trajectory_id,
        extension: AtifExtension {
            namespace: namespace.to_owned(),
            data,
        },
    }
}
