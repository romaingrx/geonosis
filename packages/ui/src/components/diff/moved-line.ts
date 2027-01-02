import { parseDiffFromFile } from "@pierre/diffs";
import { type LinePlace, type Row, rowAt, rowsOf } from "./rows";

/** Where a line of one patch is in a later patch of the same file. A line that
 *  is gone gives the line that took its place. */
export function movedLine(
	before: string,
	after: string,
	line: LinePlace,
): LinePlace | undefined {
	const old = rowsOf(before);
	const now = rowsOf(after);
	const index = rowAt(old, line);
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
