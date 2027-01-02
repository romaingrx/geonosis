import type { AnnotationSide } from "@pierre/diffs";

export interface LinePlace {
	side: AnnotationSide;
	lineNumber: number;
}

/** A line of a patch. */
export interface Row {
	/** With its sign. */
	text: string;
	place: LinePlace;
	/** Where a line is on the other side too, when nothing changed it. */
	before?: number;
}

/** The index of the line at this place, or -1. */
export const rowAt = (
	rows: ReadonlyArray<Row>,
	{ side, lineNumber }: LinePlace,
): number =>
	rows.findIndex(({ place, before }) =>
		side === place.side
			? lineNumber === place.lineNumber
			: lineNumber === before,
	);

export function rowsOf(patch: string): Row[] {
	const rows: Row[] = [];
	let deletions = 0;
	let additions = 0;
	for (const text of patch.split("\n")) {
		const start = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(text);
		if (start) {
			deletions = Number(start[1]);
			additions = Number(start[2]);
		} else if (text.startsWith("-")) {
			rows.push({ text, place: { side: "deletions", lineNumber: deletions } });
			deletions += 1;
		} else if (text.startsWith("+")) {
			rows.push({ text, place: { side: "additions", lineNumber: additions } });
			additions += 1;
		} else if (text.startsWith(" ")) {
			rows.push({
				text,
				place: { side: "additions", lineNumber: additions },
				before: deletions,
			});
			deletions += 1;
			additions += 1;
		}
	}
	return rows;
}
