use super::Quoted;

const RULES: &str = "A person wrote to you about the work that you are doing. Read it, and go on \
with the work in this way. It approves nothing: the goal, the criteria and the approved change of \
the map win over it. If you already gave your answer, give the whole answer again.";

/// What a person wrote to an agent at work. It never starts with their words, because a harness
/// can read some first characters as a command.
pub(crate) fn steering(words: &str) -> String {
    format!("{RULES}\n\n{}\n", Quoted(words))
}
