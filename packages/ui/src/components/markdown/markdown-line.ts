import type { Token, Tokens } from "marked";
import { BLANK_LINES, createMarked, plainTokenText } from "./marked";

const marked = createMarked();

function isList(token: Token): token is Tokens.List {
	return token.type === "list";
}

function isTable(token: Token): token is Tokens.Table {
	return token.type === "table";
}

function blockTexts(token: Token): string[] {
	if (isTable(token))
		return [token.header, ...token.rows]
			.flat()
			.map((cell) => plainTokenText(cell.tokens));
	if (isList(token)) return token.items.flatMap((item) => blockTexts(item));
	switch (token.type) {
		case "list_item":
		case "blockquote":
			return (token.tokens ?? []).flatMap((child) => blockTexts(child));
		case "space":
		case "hr":
			return [];
		default: {
			const text = plainTokenText([token]);
			return BLANK_LINES.has(text) ? [] : [text];
		}
	}
}

/** The text of a Markdown field on one line, without its marks, for a row
 *  that shows the start of a long text. */
export function markdownLine(source: string): string {
	return marked
		.lexer(source)
		.flatMap((token) => blockTexts(token))
		.join(" ")
		.replaceAll(/\s+/g, " ")
		.trim();
}
