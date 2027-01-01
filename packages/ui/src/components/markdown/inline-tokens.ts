import { Lexer, type Token } from "marked";
import { createMarked, plainTokenText } from "./marked";

const { defaults } = createMarked();

/** The inline Markdown of a title or another short text, where `#` or `-` at
 *  the start is text. A source that would show nothing stays literal. */
export function inlineTokens(source: string): Token[] {
	const tokens = Lexer.lexInline(source, defaults);
	return plainTokenText(tokens) === ""
		? [{ type: "text", raw: source, text: source }]
		: tokens;
}

/** The words that `<InlineMarkdown>` shows, for a name that holds no elements. */
export function inlineMarkdownText(source: string): string {
	return plainTokenText(inlineTokens(source));
}
