use super::{Id, Line, Map};

/// The drawing of the map, then each part with its promises, as Markdown.
#[must_use]
pub fn page(map: &Map) -> String {
    let mut lines = vec![
        "<!-- Written by `geonosis map write`. Do not edit. -->\n\n# The map\n".to_owned(),
        "An arrow means \"uses\". Code cannot prove a dotted one, so a person declared it.\n"
            .to_owned(),
    ];
    lines.extend(flowchart(map));
    for (id, part) in &map.parts {
        lines.push(format!("\n## {id}\n"));
        lines.push(format!("{}. Owner: {}.", part.purpose, part.owner));
        if !part.promises.is_empty() {
            lines.push(String::new());
        }
        lines.extend(part.promises.values().map(|promise| {
            let guard = match &promise.check {
                Some(check) => format!("Guarded by `{check}`."),
                None => "**Unguarded.**".to_owned(),
            };
            format!("- {}. {guard}", promise.text)
        }));
    }
    lines.push(String::new());
    lines.join("\n")
}

fn flowchart(map: &Map) -> Vec<String> {
    let mut lines = vec!["```mermaid".to_owned(), "flowchart TD".to_owned()];
    for (id, part) in &map.parts {
        let unguarded = part
            .promises
            .values()
            .filter(|promise| promise.check.is_none());
        let warning = match unguarded.count() {
            0 => String::new(),
            count => format!("<br/>⚠ unguarded promises: {count}"),
        };
        lines.push(format!(
            "  {}[\"<b>{id}</b><br/>{}{warning}\"]",
            node(id),
            label(&part.purpose)
        ));
    }
    for (id, system) in &map.systems {
        lines.push(format!(
            "  {}([\"<b>{id}</b><br/>{}\"])",
            node(id),
            label(&system.purpose)
        ));
        lines.push(format!("  style {} stroke-dasharray:5 5", node(id)));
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

/// Mermaid reserves words such as `end`, so a box never has the bare id.
fn node(id: &Id) -> String {
    format!("part-{id}")
}

fn label(text: &Line) -> String {
    text.0
        .replace('#', "#35;")
        .replace('"', "#quot;")
        .replace('<', "#lt;")
        .replace('>', "#gt;")
}
