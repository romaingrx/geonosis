import { t } from "@lingui/core/macro";
import { type LinePlace, type Row, rowAt, rowsOf } from "./rows";
import type { DiffFile, DiffLine } from "./types";

/** A line of a file of the change. */
export interface FileLine {
	path: string;
	row: Row;
}

export function lineAt(
	files: ReadonlyArray<DiffFile>,
	path: string,
	place: LinePlace,
): FileLine | undefined {
	const rows = rowsIn(files.find((file) => file.path === path));
	const row = rows[rowAt(rows, place)];
	return row && { path, row };
}

/** The line before or after this one, also in another file. */
export function lineBeside(
	files: ReadonlyArray<DiffFile>,
	line: FileLine,
	step: 1 | -1,
): FileLine | undefined {
	const at = files.findIndex(({ path }) => path === line.path);
	const rows = rowsIn(files[at]);
	const row = rows[rowAt(rows, line.row.place) + step];
	if (row) return { path: line.path, row };
	const others = step === 1 ? files.slice(at + 1) : files.slice(0, at);
	return lineAtEdge(others, step);
}

/** The first line, or the last one on the way back. A file can have none. */
export function lineAtEdge(
	files: ReadonlyArray<DiffFile>,
	step: 1 | -1,
): FileLine | undefined {
	const hasLines = (file: DiffFile) => rowsIn(file).length > 0;
	const file =
		step === 1
			? files.find((one) => hasLines(one))
			: files.findLast((one) => hasLines(one));
	const row = rowsIn(file).at(step === 1 ? 0 : -1);
	return file && row && { path: file.path, row };
}

const rowsIn = (file: DiffFile | undefined) => rowsOf(file?.patch ?? "");

export function diffLine({ path, row }: FileLine): DiffLine {
	const { side, lineNumber } = row.place;
	if (side === "deletions") {
		return { path, kind: "old", before: lineNumber, number: undefined };
	}
	return row.before === undefined
		? { path, kind: "new", number: lineNumber }
		: { path, kind: "old", before: row.before, number: lineNumber };
}

export function lineName(line: DiffLine): string {
	if (line.kind === "new") return t`New line ${line.number}`;
	return line.number === undefined
		? t`Removed line ${line.before}`
		: t`Line ${line.number}`;
}
