import type { LineOrigins, OriginCommit } from "@geonosis/api/types";

/** The commit that a line came from, by its number before the change. */
export function commitOfLine(
	{ ranges, commits }: LineOrigins,
	line: number,
): OriginCommit | undefined {
	const range = ranges.find(({ first, last }) => first <= line && line <= last);
	return commits.find(({ commit }) => commit === range?.commit);
}
