const HIDDEN = /[\p{Cc}\p{Default_Ignorable_Code_Point}\uFFF9-\uFFFB]/gu;
/** The ends of lines, and what emoji and joined letters need. */
const NEEDED = /[\n\r\t\u061C\u200C-\u200F\p{Variation_Selector}]/u;

/** Shows the characters that nobody sees, because they can make code look like
 *  other code. */
export const visible = (text: string): string =>
	text.replaceAll(HIDDEN, (character) =>
		NEEDED.test(character) ? character : `⟨U+${hex(character)}⟩`,
	);

const hex = (character: string) =>
	(character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0");
