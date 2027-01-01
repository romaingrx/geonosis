use api::{changes::Covered, comments::CommentPart};

use super::{Quoted, Section};
use crate::comments::{Comment, Parts};

const RULE: &str = "\
Keep these comments in mind. The goal, the criteria and the approved change of the map win over them.";

/// Without a comment the prompt leaves it out.
pub(in crate::runs) fn comments_section(
    comments: &[Comment],
    parts: &Parts,
) -> serde_json::Result<Section> {
    let comments = comments.iter().map(|comment| quoted(comment, parts));
    let comments = comments.collect::<serde_json::Result<Vec<_>>>()?;
    let text = if comments.is_empty() {
        String::new()
    } else {
        format!("{RULE}\n\n{}", comments.join("\n\n"))
    };
    Ok(("What people said about its parts", text))
}

fn quoted(comment: &Comment, parts: &Parts) -> serde_json::Result<String> {
    let (kind, words) = match &comment.about {
        CommentPart::Cover {
            cover: Covered::Criterion { id, .. },
        } => (
            "criterion",
            comment.words.clone().unwrap_or_else(|| id.clone()),
        ),
        CommentPart::Cover {
            cover: Covered::Promise { text, .. },
        } => ("promise", text.clone()),
        CommentPart::MapChange { difference } => {
            ("change of the map", serde_json::to_string(difference)?)
        }
    };
    let about = if parts.has(&comment.about) {
        format!("About this {kind}:")
    } else if parts.has_another_version(&comment.about) {
        format!("About an earlier version of a {kind}:")
    } else {
        format!("About a {kind} that is not in this change:")
    };
    Ok(format!(
        "{about}\n\n{}\n\nThe comment:\n\n{}",
        Quoted(&words),
        Quoted(&comment.text)
    ))
}
