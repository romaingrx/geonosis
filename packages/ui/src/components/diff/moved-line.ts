import { type AnnotationSide, parseDiffFromFile } from "@pierre/diffs";

export interface LinePlace {
	side: AnnotationSide;
	lineNumber: number;
}

interface Row {
	text: string;
	place: LinePlace;
	/** Where a line is on the other side too, when nothing changed it. */
	before?: number;
}

/** Where a line of one patch is in a later patch of the same file. A line that
 *  is gone gives the line that took its place. */
export function movedLine(
	before: string,
	after: string,
	line: LinePlace,
): LinePlace | undefined {
	const old = rowsOf(before);
	const now = rowsOf(after);
	const index = old.findIndex(({ place, before: number }) =>
		line.side === place.side
			? line.lineNumber === place.lineNumber
			: line.lineNumber === number,
	);
	if (index === -1) return undefined;
	return now[Math.min(movedIndex(old, now, index), now.length - 1)]?.place;
}

function movedIndex(
	before: ReadonlyArray<Row>,
	after: ReadonlyArray<Row>,
	index: number,
): number {
	const { hunks } = parseDiffFromFile(asFile(before), asFile(after), {
		context: 0,
	});
	let shift = 0;
	for (const { deletionStart, deletionCount, additionCount } of hunks) {
		// A hunk that only adds names the line before it.
		const start = deletionCount === 0 ? deletionStart : deletionStart - 1;
		if (index < start) break;
		if (index < start + deletionCount) return start + shift;
		shift += additionCount - deletionCount;
	}
	return index + shift;
}

function asFile(rows: ReadonlyArray<Row>) {
	return {
		name: "patch",
		contents: rows.map(({ text }) => `${text}\n`).join(""),
	};
}

function rowsOf(patch: string): Row[] {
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
