const MARKER_HEIGHT = 24;
const GAP = 2;

/** Where each marker stands: in the line of its words, or under the marker
 *  before it when that one is in the way. */
export function markerTops(
	lines: ReadonlyArray<{ note: string; middle: number }>,
): ReadonlyMap<string, number> {
	const tops = new Map<string, number>();
	let free = Number.NEGATIVE_INFINITY;
	for (const { note, middle } of lines.toSorted(
		(a, b) => a.middle - b.middle,
	)) {
		const top = Math.max(Math.round(middle - MARKER_HEIGHT / 2), free);
		tops.set(note, top);
		free = top + MARKER_HEIGHT + GAP;
	}
	return tops;
}
