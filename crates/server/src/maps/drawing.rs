use std::collections::BTreeMap;

use super::{Id, Line, Map, Part};

const LEGEND: &str = "\
```mermaid
flowchart LR
  a[\"A part\"] -- \"uses, and the code shows it\" --> b[\"Another part\"]
  a -. \"calls, and a person declared it\" .-> c([\"Outside the code\"])
  style c stroke-dasharray:5 5
```";

/// The drawing of the map, then each part with its promises, as Markdown.
#[must_use]
pub fn page(map: &Map) -> String {
    let mut lines =
        vec!["<!-- Written by `geonosis map write`. Do not edit. -->\n\n# The map\n".to_owned()];
    lines.extend(flowchart(map));
    lines.push(format!("\n## Legend\n\n{LEGEND}"));
    for (id, part) in &map.parts {
        lines.push(format!("\n## {id}\n"));
        let (purpose, owner) = (prose(&part.purpose), prose(&part.owner));
        lines.push(format!("{purpose}. Owner: {owner}."));
        if !part.promises.is_empty() {
            lines.push(String::new());
        }
        lines.extend(part.promises.values().map(|promise| {
            let guard = match &promise.check {
                Some(check) => format!("Guarded by `{}`.", check.0.replace('`', "'")),
                None => "**Unguarded.**".to_owned(),
            };
            format!("- {}. {guard}", prose(&promise.text))
        }));
    }
    lines.push(String::new());
    lines.join("\n")
}

fn flowchart(map: &Map) -> Vec<String> {
    let mut lines = vec!["```mermaid".to_owned(), "flowchart TD".to_owned()];
    let mut groups: BTreeMap<Option<&Line>, Vec<String>> = BTreeMap::new();
    for (id, part) in &map.parts {
        let boxes = groups.entry(part.group.as_ref()).or_default();
        boxes.push(part_box(id, part));
    }
    for (index, (group, boxes)) in groups.into_iter().enumerate() {
        match group {
            Some(name) => lines.extend(frame(&format!("group-{index}"), &label(name), boxes)),
            None => lines.extend(boxes),
        }
    }
    if !map.systems.is_empty() {
        let boxes = map.systems.iter().flat_map(|(id, system)| {
            let purpose = label(&system.purpose);
            [
                format!("  {}([\"<b>{id}</b><br/>{purpose}\"])", node(id)),
                format!("  style {} stroke-dasharray:5 5", node(id)),
            ]
        });
        lines.extend(frame("outside", "Outside the code", boxes.collect()));
    }
    for (id, part) in &map.parts {
        for (others, arrow) in [(&part.uses, "-->"), (&part.calls, "-.->")] {
            let arrows = others
                .iter()
                .map(|other| format!("  {} {arrow} {}", node(id), node(other)));
            lines.extend(arrows);
        }
    }
    lines.push("```".to_owned());
    lines
}

fn part_box(id: &Id, part: &Part) -> String {
    let unguarded = part
        .promises
        .values()
        .filter(|promise| promise.check.is_none());
    let warning = match unguarded.count() {
        0 => String::new(),
        count => format!("<br/>⚠ unguarded promises: {count}"),
    };
    let purpose = label(&part.purpose);
    format!("  {}[\"<b>{id}</b><br/>{purpose}{warning}\"]", node(id))
}

fn frame(id: &str, name: &str, boxes: Vec<String>) -> Vec<String> {
    let mut lines = vec![format!("  subgraph {id}[\"{name}\"]")];
    lines.extend(boxes);
    lines.push("  end".to_owned());
    lines
}

/// Mermaid reserves words such as `end`, so a box never has the bare id.
fn node(id: &Id) -> String {
    format!("part-{id}")
}

/// A comment or a block of code in a text would hide what comes after it.
fn prose(text: &Line) -> String {
    text.0.replace('<', "&lt;").replace('`', "&#96;")
}

fn label(text: &Line) -> String {
    text.0
        .replace('#', "#35;")
        .replace('"', "#quot;")
        .replace('<', "#lt;")
        .replace('>', "#gt;")
}
