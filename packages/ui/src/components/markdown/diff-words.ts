import type { JSONContent } from "@tiptap/core";
import { align, type Pair } from "./align";

/** The marks of changed words. */
export const INSERTED = "inserted";
export const DELETED = "deleted";

/** What holds a changed block that has no words to mark. */
export const BLOCK_OF = {
	[INSERTED]: "insertedBlock",
	[DELETED]: "deletedBlock",
} as const;

export type Change = typeof INSERTED | typeof DELETED;

/** A cut would draw two boxes, or two links. */
const WHOLE_MARKS: ReadonlySet<string> = new Set(["code", "link"]);

const WORDS = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu;

/** A removed line break has no words, so a sign shows it. */
const LINE_BREAK = "↵";

export const markText = (node: JSONContent, change: Change): JSONContent => ({
	...node,
	marks: [...(node.marks ?? []), { type: change }],
});

const withText = (node: JSONContent, text: string): JSONContent => ({
	...node,
	text,
});

function wordsOf(node: JSONContent): JSONContent[] {
	const isWhole = node.marks?.some(({ type }) => WHOLE_MARKS.has(type));
	if (node.text === undefined || isWhole) return [node];
	return (node.text.match(WORDS) ?? []).map((text) => withText(node, text));
}

const isEqual = (one: unknown, other: unknown) =>
	JSON.stringify(one) === JSON.stringify(other);

const isSpace = ({ before, after }: Pair<JSONContent>) =>
	before !== undefined && after?.text?.trim() === "";

const isChanged = ({ before, after }: Pair<JSONContent>) =>
	before === undefined || after === undefined;

/** Splits the pairs into runs that changed and runs that did not. A space
 *  between two changes is a part of them, so whole phrases change. */
function runsOf(pairs: readonly Pair<JSONContent>[]) {
	const runs: { changed: boolean; pairs: Pair<JSONContent>[] }[] = [];
	for (const [index, pair] of pairs.entries()) {
		const next = pairs[index + 1];
		const open = runs.at(-1);
		const joins =
			isSpace(pair) && open?.changed === true && next && isChanged(next);
		const changed = joins === true || isChanged(pair);
		if (open?.changed === changed) open.pairs.push(pair);
		else runs.push({ changed, pairs: [pair] });
	}
	return runs;
}

/** One element for each run of words, and not one for each word. */
function joinWords(nodes: readonly JSONContent[]): JSONContent[] {
	const joined: JSONContent[] = [];
	for (const node of nodes) {
		const last = joined.at(-1);
		if (
			last?.text !== undefined &&
			node.text !== undefined &&
			isEqual(last.marks ?? [], node.marks ?? [])
		) {
			last.text += node.text;
		} else joined.push({ ...node });
	}
	return joined;
}

function changedWords(nodes: JSONContent[], change: Change): JSONContent[] {
	return joinWords(
		nodes.flatMap((node) => {
			if (node.text !== undefined) return [markText(node, change)];
			const sign = markText({ type: "text", text: LINE_BREAK }, change);
			return change === DELETED ? [sign] : [sign, node];
		}),
	);
}

/** The words of a line before and after, with a mark on those that changed. */
export function diffWords(
	before: readonly JSONContent[],
	after: readonly JSONContent[],
): JSONContent[] {
	const pairs = align(
		before.flatMap((node) => wordsOf(node)),
		after.flatMap((node) => wordsOf(node)),
		isEqual,
	);
	return runsOf(pairs).flatMap(({ changed, pairs: run }) => {
		const gone = run.flatMap((pair) => (pair.before ? [pair.before] : []));
		const come = run.flatMap((pair) => (pair.after ? [pair.after] : []));
		return changed
			? [changedWords(gone, DELETED), changedWords(come, INSERTED)].flat()
			: joinWords(come);
	});
}

const CHANGES: ReadonlySet<string | undefined> = new Set([
	INSERTED,
	DELETED,
	...Object.values(BLOCK_OF),
]);

/** Gives each change a number. Changes that touch are one, also across blocks. */
export function numberChanges(nodes: readonly JSONContent[]): JSONContent[] {
	let count = 0;
	let isOpen = false;
	const numbered = () => {
		if (!isOpen) count += 1;
		isOpen = true;
		return { change: count };
	};
	const visit = (node: JSONContent): JSONContent => {
		if (CHANGES.has(node.type)) return { ...node, attrs: numbered() };
		if (node.marks?.some(({ type }) => CHANGES.has(type))) {
			const attrs = numbered();
			return {
				...node,
				marks: node.marks.map((mark) =>
					CHANGES.has(mark.type) ? { ...mark, attrs } : mark,
				),
			};
		}
		if (node.content === undefined) {
			isOpen &&= node.text === undefined;
			return node;
		}
		return { ...node, content: node.content.map((child) => visit(child)) };
	};
	return nodes.map((node) => visit(node));
}
