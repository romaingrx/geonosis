/** What nobody sees, except the ends of lines, tabs, and what emoji and joined
 *  letters need. */
const HIDDEN =
	/\r(?!\n|$)|(?![\n\r\t\p{Join_Control}]|\uFE0E|\uFE0F)[\p{Cc}\p{Default_Ignorable_Code_Point}\u2028\u2029\uFFF9-\uFFFB]/gu;
/** Emoji and joined letters never need one here. */
const MISPLACED_JOINER =
	/(?<=[\p{ASCII}\p{Join_Control}])(?:\p{Join_Control}|\uFE0E|\uFE0F)(?!\u20E3)|(?<=\uFE0E|\uFE0F)(?:\uFE0E|\uFE0F)/gu;

/** Shows the characters that nobody sees, because they can make code look like
 *  other code. */
export const visible = (text: string): string =>
	text.replaceAll(HIDDEN, marked).replaceAll(MISPLACED_JOINER, marked);

const marked = (character: string) =>
	`⟨U+${(character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}⟩`;
