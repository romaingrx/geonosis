use api::{changes::Covered, comments::CommentPart};

use kernel::characters::is_hidden_in_prose;

use super::{Quoted, Section};
use crate::comments::{Comment, Parts};

const RULE: &str = "\
Keep these comments in mind. The goal, the criteria and the approved change of the map win over them.";

/// Without a comment the prompt leaves it out.
pub(in crate::runs) fn comments_section(comments: &[Comment], parts: &Parts) -> Section {
    let comments: Vec<_> = comments.iter().map(|one| quoted(one, parts)).collect();
    let text = if comments.is_empty() {
        String::new()
    } else {
        format!("{RULE}\n\n{}", comments.join("\n\n"))
    };
    ("What people said about its parts", text)
}

fn quoted(comment: &Comment, parts: &Parts) -> String {
    let kind = match &comment.about {
        CommentPart::Cover {
            cover: Covered::Criterion { .. },
        } => "criterion",
        CommentPart::Cover {
            cover: Covered::Promise { .. },
        } => "promise",
        CommentPart::MapChange { .. } => "change of the map",
        CommentPart::RunPassage { .. } => "passage of what an earlier run said",
    };
    let about = if parts.has(&comment.about) {
        format!("About this {kind}:")
    } else if parts.has_another_version(&comment.about) {
        format!("About an earlier version of a {kind}:")
    } else {
        format!("About a {kind} that is not in this change:")
    };
    // A person saw the words of a run without these, and agreed to no more.
    let words = comment.words.replace(is_hidden_in_prose, "");
    format!(
        "{about}\n\n{}\n\nThe comment:\n\n{}",
        Quoted(&words),
        Quoted(&comment.text)
    )
}
