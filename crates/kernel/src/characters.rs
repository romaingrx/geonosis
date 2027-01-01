//! What a person can see of a text.

/// Whether a person sees nothing of the text.
#[must_use]
pub fn is_blank(text: &str) -> bool {
    text.chars().all(|character| {
        character.is_whitespace() || is_ignorable(character) || character == '\u{2800}'
    })
}

/// Line breaks and characters that a person cannot see, but an agent reads.
/// Emoji, joined letters and right-to-left text need a few of them.
#[must_use]
pub const fn is_hidden(character: char) -> bool {
    let needed = matches!(
        character,
        '\u{61C}' | '\u{200C}'..='\u{200F}' | '\u{FE0E}' | '\u{FE0F}'
    );
    character.is_control()
        || matches!(character, '\u{2028}' | '\u{2029}' | '\u{FFF9}'..='\u{FFFB}')
        || (is_ignorable(character) && !needed)
}

/// Like [`is_hidden`], for a text that can have several lines.
#[must_use]
pub const fn is_hidden_in_prose(character: char) -> bool {
    is_hidden(character) && !matches!(character, '\n' | '\t')
}

/// The Unicode property `Default_Ignorable_Code_Point`.
const fn is_ignorable(character: char) -> bool {
    matches!(
        character,
        '\u{AD}'
            | '\u{34F}'
            | '\u{61C}'
            | '\u{115F}'..='\u{1160}'
            | '\u{17B4}'..='\u{17B5}'
            | '\u{180B}'..='\u{180F}'
            | '\u{200B}'..='\u{200F}'
            | '\u{202A}'..='\u{202E}'
            | '\u{2060}'..='\u{206F}'
            | '\u{3164}'
            | '\u{FE00}'..='\u{FE0F}'
            | '\u{FEFF}'
            | '\u{FFA0}'
            | '\u{FFF0}'..='\u{FFF8}'
            | '\u{1BCA0}'..='\u{1BCA3}'
            | '\u{1D173}'..='\u{1D17A}'
            | '\u{E0000}'..='\u{E0FFF}'
    )
}
