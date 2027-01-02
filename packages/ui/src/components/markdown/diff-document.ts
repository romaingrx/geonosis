import type { JSONContent } from "@tiptap/core";
import { align } from "./align";
import {
	BLOCK_OF,
	type Change,
	DELETED,
	diffWords,
	INSERTED,
	markText,
	numberChanges,
} from "./diff-words";

/** A block with fewer shared words took the place of the other one. */
const LEAST_SHARED = 0.3;

const LINES: ReadonlySet<string | undefined> = new Set([
	"paragraph",
	"heading",
]);

/** Their look says something, and words alone would hide that it changed. */
const LOOKS: ReadonlyMap<string | undefined, string> = new Map([
	["heading", "level"],
	["taskItem", "checked"],
]);

const textOf = ({ text, content = [] }: JSONContent): string =>
	text ?? content.map((child) => textOf(child)).join(" ");

const wordsIn = (node: JSONContent) =>
	new Set(
		textOf(node)
			.toLowerCase()
			.match(/[\p{L}\p{N}_]+/gu),
	);

function isSimilar(before: JSONContent, after: JSONContent): boolean {
	const olds = wordsIn(before);
	const news = wordsIn(after);
	const shared = [...olds].filter((word) => news.has(word)).length;
	return shared > 0 && shared >= LEAST_SHARED * Math.max(olds.size, news.size);
}

const columnsOf = (table: JSONContent) => table.content?.[0]?.content?.length;

/** Whether the words can change inside one block. */
function canMerge(before: JSONContent, after: JSONContent): boolean {
	if (before.type !== after.type || before.type === "codeBlock") return false;
	const look = LOOKS.get(before.type);
	if (look && before.attrs?.[look] !== after.attrs?.[look]) return false;
	if (after.type === "table") return columnsOf(before) === columnsOf(after);
	if (after.type !== "tableRow") return true;
	// A row with another number of cells would break its table.
	const cells = after.content ?? [];
	return (
		before.content?.length === cells.length &&
		before.content.every(({ type }, index) => type === cells[index]?.type)
	);
}

function mergeBlock(before: JSONContent, after: JSONContent): JSONContent {
	const [olds, news] = [before.content ?? [], after.content ?? []];
	if (LINES.has(after.type))
		return { ...after, content: diffWords(olds, news) };
	const content =
		after.type === "tableRow"
			? news.map((cell, index) => mergeBlock(olds[index] ?? {}, cell))
			: diffBlocks(olds, news);
	return { ...after, content };
}

/** Code and a line have no words to mark, so the mark stands around them. */
function markBlock(block: JSONContent, change: Change): JSONContent {
	if (block.text !== undefined) return markText(block, change);
	if (block.type === "codeBlock" || block.type === "horizontalRule")
		return { type: BLOCK_OF[change], content: [block] };
	if (block.content === undefined) return block;
	return {
		...block,
		content: block.content.map((child) => markBlock(child, change)),
	};
}

const isEqual = (one: JSONContent, other: JSONContent) =>
	JSON.stringify(one) === JSON.stringify(other);

/** Blocks between two that stayed: some changed, others came or went. */
function diffGap(olds: JSONContent[], news: JSONContent[]): JSONContent[] {
	const pairs = align(
		olds,
		news,
		(before, after) => canMerge(before, after) && isSimilar(before, after),
	);
	return pairs.map(({ before, after }) => {
		if (before === undefined) return markBlock(after, INSERTED);
		if (after === undefined) return markBlock(before, DELETED);
		return mergeBlock(before, after);
	});
}

function diffBlocks(olds: JSONContent[], news: JSONContent[]): JSONContent[] {
	const blocks: JSONContent[] = [];
	let gone: JSONContent[] = [];
	let come: JSONContent[] = [];
	const closeGap = () => {
		blocks.push(...diffGap(gone, come));
		gone = [];
		come = [];
	};
	for (const { before, after } of align(olds, news, isEqual)) {
		if (before === undefined) come.push(after);
		else if (after === undefined) gone.push(before);
		else {
			closeGap();
			blocks.push(after);
		}
	}
	closeGap();
	return blocks;
}

/** One document with the words of both, and a mark on each that changed. */
export const diffDocument = (
	before: JSONContent,
	after: JSONContent,
): JSONContent => ({
	...after,
	content: numberChanges(diffBlocks(before.content ?? [], after.content ?? [])),
});
