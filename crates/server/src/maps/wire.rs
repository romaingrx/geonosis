use api::maps as wire;

use super::{Id, Map, Part, Promise, System};

impl From<&Map> for wire::MapShape {
    fn from(map: &Map) -> Self {
        Self {
            parts: map.parts.iter().map(part).collect(),
            systems: map.systems.iter().map(system).collect(),
        }
    }
}

fn part((id, part): (&Id, &Part)) -> wire::MapPart {
    wire::MapPart {
        id: id.to_string(),
        purpose: part.purpose.to_string(),
        owner: part.owner.to_string(),
        uses: part.uses.iter().map(ToString::to_string).collect(),
        calls: part.calls.iter().map(ToString::to_string).collect(),
        promises: part.promises.iter().map(promise).collect(),
    }
}

fn promise((id, promise): (&Id, &Promise)) -> wire::MapPromise {
    wire::MapPromise {
        id: id.to_string(),
        text: promise.text.to_string(),
        check: promise.check.as_ref().map(ToString::to_string),
    }
}

fn system((id, system): (&Id, &System)) -> wire::MapSystem {
    wire::MapSystem {
        id: id.to_string(),
        purpose: system.purpose.to_string(),
    }
}
