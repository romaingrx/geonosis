import { Lexer, type Token, Tokenizer } from "marked";
import { createMarked, plainTokenText } from "./marked";

// A title is often in a button or a link, which can hold no other link. So a
// link stays literal, and its address is never hidden.
const { defaults } = createMarked().use({
	tokenizer: {
		link: () => undefined,
		// A code block would join its language and its lines into one command, so
		// code on several lines shows its exact characters.
		codespan(src) {
			const token = Tokenizer.prototype.codespan.call(this, src);
			return token?.raw.includes("\n") ? { ...token, text: token.raw } : token;
		},
	},
});

/** The inline Markdown of a title or another short text, where `#` or `-` at
 *  the start is text. */
export function inlineTokens(source: string): Token[] {
	return Lexer.lexInline(source, defaults);
}

/** The words that `<InlineMarkdown>` shows, for a name that holds no elements. */
export function inlineMarkdownText(source: string): string {
	return plainTokenText(inlineTokens(source));
}
