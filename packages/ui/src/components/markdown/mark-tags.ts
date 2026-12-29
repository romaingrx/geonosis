import type { JSONContent, MarkdownRendererHelpers } from "@tiptap/core";
import type { Token } from "marked";
import { createMarked, decodeEntities } from "./marked";

const TAGS: ReadonlyMap<string, string> = new Map([
	["bold", "strong"],
	["italic", "em"],
	["strike", "s"],
]);

const TOKEN_MARKS: ReadonlyMap<string, string> = new Map([
	["strong", "bold"],
	["em", "italic"],
	["del", "strike"],
]);

const PARSER = createMarked();

function tagMarks(node: JSONContent): string[] {
	return (node.marks ?? [])
		.map(({ type }) => type)
		.filter((type) => TAGS.has(type));
}

function wrapInTag(inner: string, mark: string): string {
	const tag = TAGS.get(mark);
	if (tag === undefined) throw new Error(`No tag for the mark ${mark}.`);
	return `<${tag}>${inner}</${tag}>`;
}

/** Each character that is not a space, with its marks. */
function describeText(text: string, marks: readonly string[]): string[] {
	const names = [...new Set(marks)].toSorted().join(",");
	return Array.from(text.replaceAll(/\s/g, ""), (letter) => letter + names);
}

function describeNodes(nodes: readonly JSONContent[]): string[] {
	return nodes.flatMap((node) => describeText(node.text ?? "", tagMarks(node)));
}

function describeTokens(
	tokens: readonly Token[],
	marks: readonly string[] = [],
): string[] {
	return tokens.flatMap((token) => {
		const mark = TOKEN_MARKS.get(token.type);
		const inner = mark === undefined ? marks : [...marks, mark];
		if ("tokens" in token && token.tokens)
			return describeTokens(token.tokens, inner);
		if (token.type === "br" || !("text" in token)) return [];
		const text = String(token.text);
		return describeText(
			token.type === "text" ? decodeEntities(text) : text,
			inner,
		);
	});
}

function parsesBack(markdown: string, nodes: readonly JSONContent[]): boolean {
	const tokens = new PARSER.Lexer(PARSER.defaults).inlineTokens(markdown);
	return describeTokens(tokens).join(",") === describeNodes(nodes).join(",");
}

/**
 * Asterisks cannot write each mark: a bold that ends inside an italic, or
 * after a full stop and before a letter, reads back as plain asterisks. The
 * texts of such a block get tags instead, which GitHub reads too.
 */
export function withMarkTags(
	helpers: MarkdownRendererHelpers,
): MarkdownRendererHelpers {
	return {
		...helpers,
		renderChildren(children, separator) {
			const markdown = helpers.renderChildren(children, separator);
			const nodes = Array.isArray(children) ? children : [children];
			if (
				nodes.every((node) => tagMarks(node).length === 0) ||
				parsesBack(markdown, nodes)
			)
				return markdown;
			return nodes
				.map((node) => {
					const marks = tagMarks(node);
					const plain = {
						...node,
						marks: node.marks?.filter(({ type }) => !TAGS.has(type)),
					};
					return marks.reduce(
						(inner, mark) => wrapInTag(inner, mark),
						helpers.renderChildren([plain]),
					);
				})
				.join("");
		},
	};
}
