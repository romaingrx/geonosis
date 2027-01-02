use std::iter;

use kernel::{
    characters::is_hidden_in_prose,
    comments::{Part, Source},
};

use super::{Quoted, Section};
use crate::{
    comments::{Comment, Parts, is_criterion},
    people::Login,
};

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
    let kind = match comment.part {
        Part::Cover if is_criterion(&comment.about) => "criterion",
        Part::Cover => "promise",
        Part::MapChange => "change of the map",
        Part::Passage(Source::Run) => "passage of what an earlier run said",
        Part::Passage(Source::Question) => "passage of what an earlier run asked",
        Part::Passage(Source::Goal) => "passage of the goal",
        Part::Passage(Source::Description) => "passage of the description",
    };
    let about = if parts.has(&comment.about) {
        format!("About this {kind}:")
    } else if parts.has_another_version(&comment.about) {
        format!("About another version of a {kind}:")
    } else {
        format!("About a {kind} that is not in this change:")
    };
    // A person saw the words without these, and agreed to no more.
    let words = comment.words.replace(is_hidden_in_prose, "");
    let mut thread = format!("{about}\n\n{}\n\n", Quoted(&words));
    let said = |verb, by: &Login, text| format!("{} {verb}:\n\n{}", by.as_str(), Quoted(text));
    let first = said("commented", &comment.by, &comment.text);
    let replies = comment.replies.iter();
    let replies = replies.map(|reply| said("replied", &reply.by, &reply.text));
    let all: Vec<_> = iter::once(first).chain(replies).collect();
    thread.push_str(&all.join("\n\n"));
    thread
}
