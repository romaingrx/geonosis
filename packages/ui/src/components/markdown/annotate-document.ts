import type { JSONContent } from "@tiptap/core";
import {
	type Place,
	placeNotes,
	splitText,
	type TextNote,
} from "../text-notes";

export const NOTED_MARK = "noted";

/** A cut would draw two boxes, or two links. */
const WHOLE_MARKS: ReadonlySet<string> = new Set(["code", "link"]);

/** A block ends its line, so that its last word does not touch the next one. */
const textOf = ({ text, content = [] }: JSONContent): string =>
	text ?? `${content.map((node) => textOf(node)).join("")}\n`;

function markNode(
	node: JSONContent,
	offset: number,
	places: ReadonlyArray<Place>,
): JSONContent[] {
	if (node.text === undefined) {
		let position = offset;
		const content = node.content?.flatMap((child) => {
			const start = position;
			position += textOf(child).length;
			return markNode(child, start, places);
		});
		return [content ? { ...node, content } : node];
	}
	const { marks = [] } = node;
	const noted = [...marks, { type: NOTED_MARK }];
	if (marks.some(({ type }) => WHOLE_MARKS.has(type))) {
		const end = offset + node.text.length;
		const isNoted = places.some((at) => at.start < end && at.end > offset);
		return [isNoted ? { ...node, marks: noted } : node];
	}
	return splitText(node.text, offset, places).map(({ text, isNoted }) => ({
		type: "text",
		text,
		marks: isNoted ? noted : marks,
	}));
}

const notesEnding = (
	places: ReadonlyArray<Place>,
	after: number,
	until: number,
) =>
	places
		.filter(({ end }) => end > after && end <= until)
		.map(({ note }) => note);

/** Some blocks of a document, up to one where notes follow. */
interface Passage {
	/** The index of its last block. It stays when notes above come and go, so
	 *  that the notes here keep their state. */
	last: number;
	nodes: JSONContent[];
	notes: ReadonlyArray<TextNote>;
}

/** Marks the words of the notes, and splits the document under them. */
export function annotateDocument(
	document: JSONContent,
	notes: ReadonlyArray<TextNote>,
): { passages: Passage[]; lost: ReadonlyArray<TextNote> } {
	const { places, lost } = placeNotes(textOf(document), notes);
	const passages: Passage[] = [];
	let offset = 0;
	for (const [index, block] of (document.content ?? []).entries()) {
		const start = offset;
		offset += textOf(block).length;
		const nodes = markNode(block, start, places);
		const ending = notesEnding(places, start, offset);
		const open = passages.at(-1);
		if (open?.notes.length === 0) {
			open.last = index;
			open.nodes.push(...nodes);
			open.notes = ending;
		} else passages.push({ last: index, nodes, notes: ending });
	}
	return { passages, lost };
}
