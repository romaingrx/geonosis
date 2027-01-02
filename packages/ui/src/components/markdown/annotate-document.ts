import type { JSONContent } from "@tiptap/core";
import {
	notesAt,
	type Place,
	type Placed,
	placeNotes,
	splitText,
	type TextNote,
	type WordsOfNotes,
} from "../text-notes";

export const NOTED_MARK = "noted";

const LINK = "link";

/** A cut would draw two boxes, or two links. */
const WHOLE_MARKS: ReadonlySet<string> = new Set(["code", LINK]);

/** What the mark of noted words holds. */
export interface NotedAttributes {
	words: WordsOfNotes;
	isLink: boolean;
}

/** A block ends its line, so that its last word does not touch the next one. */
const textOf = ({ text, content = [] }: JSONContent): string =>
	text ?? `${content.map((node) => textOf(node)).join("")}\n`;

function markText(
	node: JSONContent & { text: string },
	offset: number,
	places: ReadonlyArray<Place>,
): JSONContent[] {
	const { text, marks = [] } = node;
	const isWhole = marks.some(({ type }) => WHOLE_MARKS.has(type));
	const isLink = marks.some(({ type }) => type === LINK);
	const pieces = isWhole
		? [{ text, words: notesAt(offset, offset + text.length, places) }]
		: splitText(text, offset, places);
	return pieces.map((piece) => ({
		type: "text",
		text: piece.text,
		marks: piece.words
			? [...marks, { type: NOTED_MARK, attrs: { words: piece.words, isLink } }]
			: marks,
	}));
}

function markNodes(
	nodes: ReadonlyArray<JSONContent>,
	offset: number,
	places: ReadonlyArray<Place>,
): JSONContent[] {
	let position = offset;
	return nodes.flatMap((node) => {
		const start = position;
		position += textOf(node).length;
		const { text } = node;
		if (text !== undefined) return markText({ ...node, text }, start, places);
		return [
			node.content
				? { ...node, content: markNodes(node.content, start, places) }
				: node,
		];
	});
}

/** Marks the words of the notes in the blocks of a document. */
export function annotateDocument(
	document: JSONContent,
	notes: ReadonlyArray<TextNote>,
): { blocks: JSONContent[]; placed: Placed } {
	const placed = placeNotes(textOf(document), notes);
	return {
		blocks: markNodes(document.content ?? [], 0, placed.places),
		placed,
	};
}
