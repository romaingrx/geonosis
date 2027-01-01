import { type TextQuote, quoteOf } from "./quote";

/** Marks what stands between the blocks of a text and is not a part of it. */
export const NOT_TEXT = "data-not-text";

/** They start a line, also in the quote that an agent reads. */
const LINES: ReadonlySet<string> = new Set([
	"P",
	"H1",
	"H2",
	"H3",
	"H4",
	"H5",
	"H6",
	"PRE",
	"BR",
]);

/** The texts of `root`, and the elements that start a line. */
function readNodes(root: Element): Node[] {
	// oxlint-disable-next-line dom/no-element-search -- No ref holds the texts of a document that TipTap renders.
	const walker = document.createTreeWalker(
		root,
		NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
		(node) => {
			if (!(node instanceof Element)) return NodeFilter.FILTER_ACCEPT;
			if (node.hasAttribute(NOT_TEXT)) return NodeFilter.FILTER_REJECT;
			return LINES.has(node.tagName)
				? NodeFilter.FILTER_ACCEPT
				: NodeFilter.FILTER_SKIP;
		},
	);
	const nodes: Node[] = [];
	while (walker.nextNode()) nodes.push(walker.currentNode);
	return nodes;
}

export interface SelectedQuote {
	quote: TextQuote;
	range: Range;
}

/** What a person selected in the text of `root`. Null when the selection is
 *  empty, or also holds something outside the text. */
export function selectedQuote(root: Element): SelectedQuote | null {
	const selection = document.getSelection();
	if (!selection || selection.isCollapsed) return null;
	const range = selection.getRangeAt(0).cloneRange();
	if (!root.contains(range.commonAncestorContainer)) return null;
	let text = "";
	let start: number | null = null;
	let end = 0;
	for (const node of readNodes(root)) {
		if (!(node instanceof Text)) {
			if (text !== "") text += "\n";
			continue;
		}
		if (range.intersectsNode(node)) {
			start ??=
				text.length + (node === range.startContainer ? range.startOffset : 0);
			end =
				text.length +
				(node === range.endContainer ? range.endOffset : node.length);
		}
		text += node.data;
	}
	const quote = start === null ? null : quoteOf(text, start, end);
	return quote && { quote, range };
}
