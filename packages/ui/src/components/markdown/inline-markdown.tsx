import type { Token } from "marked";
import { Fragment, type ReactNode } from "react";
import { MARKDOWN_CODE_CLASS } from "./classes";
import { inlineTokens } from "./inline-tokens";
import { plainTokenText } from "./marked";

function inlineNode(token: Token): ReactNode {
	const nested = "tokens" in token ? token.tokens : undefined;
	switch (token.type) {
		case "strong":
			return <strong>{inlineNodes(nested)}</strong>;
		case "em":
			return <em>{inlineNodes(nested)}</em>;
		case "del":
			return <s>{inlineNodes(nested)}</s>;
		case "codespan":
			return <code className={MARKDOWN_CODE_CLASS}>{token.text}</code>;
		case "br":
			return <br />;
		// A title is often in a button or a link, which can hold no other link.
		case "link":
			return inlineNodes(nested);
		default:
			return plainTokenText([token]);
	}
}

function inlineNodes(tokens: readonly Token[] = []): ReactNode {
	return tokens.map((token, index) => (
		// oxlint-disable-next-line react/no-array-index-key -- the tokens of one text never move.
		<Fragment key={index}>{inlineNode(token)}</Fragment>
	));
}

/** Shows a title or another short text with its code, bold and italic words.
 *  `<MarkdownView>` is for a text with paragraphs and lists. */
export function InlineMarkdown({ source }: { source: string }) {
	return inlineNodes(inlineTokens(source));
}
