import type { MapDifference, MapShape } from "@geonosis/logic/maps";

/** What a change does to a box or a line. */
export type Mark = "same" | "added" | "removed";

export interface Box {
	id: string;
	/** A system runs outside the code of the product. A difference does not say which one
	 *  it adds. */
	kind: "part" | "system" | "unknown";
	mark: Mark;
}

export interface Line {
	from: string;
	to: string;
	/** The code shows `uses`. A person declares `calls`. */
	kind: "uses" | "calls" | "unknown";
	mark: Mark;
}

/** What to draw, before anything has a place. */
export interface Drawing {
	boxes: ReadonlyArray<Box>;
	lines: ReadonlyArray<Line>;
}

export type MapView = "difference" | "before" | "after";

const lineKey = (from: string, to: string) => JSON.stringify([from, to]);

function boxesOf(shape: MapShape): Box[] {
	return [
		...shape.parts.map(({ id }): Box => ({ id, kind: "part", mark: "same" })),
		...shape.systems.map(({ id }): Box => ({
			id,
			kind: "system",
			mark: "same",
		})),
	];
}

function linesOf(shape: MapShape): Line[] {
	return shape.parts.flatMap(({ id: from, uses, calls }) => [
		...uses.map((to): Line => ({ from, to, kind: "uses", mark: "same" })),
		...calls.map((to): Line => ({ from, to, kind: "calls", mark: "same" })),
	]);
}

export function drawMap(shape: MapShape): Drawing {
	return { boxes: boxesOf(shape), lines: linesOf(shape) };
}

/** The change that one difference shows in a drawing. Null for one without a box or a line,
 *  such as a promise. */
function moveOf(
	difference: MapDifference,
):
	| { box: string; mark: Mark }
	| { from: string; to: string; mark: Mark }
	| null {
	switch (difference.kind) {
		case "part_added":
			return { box: difference.part, mark: "added" };
		case "part_removed":
			return { box: difference.part, mark: "removed" };
		case "link_added":
			return { from: difference.from, to: difference.to, mark: "added" };
		case "link_removed":
			return { from: difference.from, to: difference.to, mark: "removed" };
		case "interface_changed":
		case "library_added":
		case "library_removed":
		case "promise_changed":
		case "safeguard_changed":
			return null;
		default:
			return difference satisfies never;
	}
}

/** The map with a change on it. The marks are the same before and after the merge,
 *  because the saved map can already hold the change. */
export function drawDifference(
	shape: MapShape,
	differences: ReadonlyArray<MapDifference>,
): Drawing {
	const saved = drawMap(shape);
	const boxes = new Map(saved.boxes.map((box) => [box.id, box]));
	const lines = new Map(
		saved.lines.map((line) => [lineKey(line.from, line.to), line]),
	);
	const markBox = (id: string, mark: Mark) => {
		boxes.set(id, { id, kind: boxes.get(id)?.kind ?? "unknown", mark });
	};
	const markLine = (from: string, to: string, mark: Mark) => {
		const key = lineKey(from, to);
		lines.set(key, { from, to, kind: lines.get(key)?.kind ?? "unknown", mark });
		for (const end of [from, to]) if (!boxes.has(end)) markBox(end, "same");
	};
	for (const difference of differences) {
		const move = moveOf(difference);
		if (move === null) continue;
		if ("box" in move) markBox(move.box, move.mark);
		else markLine(move.from, move.to, move.mark);
	}
	return { boxes: [...boxes.values()], lines: [...lines.values()] };
}

const HIDDEN: Record<Exclude<MapView, "difference">, Mark> = {
	before: "added",
	after: "removed",
};

export function drawingAt({ boxes, lines }: Drawing, view: MapView): Drawing {
	if (view === "difference") return { boxes, lines };
	const hidden = HIDDEN[view];
	const shown = boxes
		.filter(({ mark }) => mark !== hidden)
		.map(({ id, kind }): Box => ({ id, kind, mark: "same" }));
	const ids = new Set(shown.map(({ id }) => id));
	return {
		boxes: shown,
		lines: lines
			.filter(
				({ from, to, mark }) => mark !== hidden && ids.has(from) && ids.has(to),
			)
			.map(({ from, to, kind }): Line => ({ from, to, kind, mark: "same" })),
	};
}

/** Whether a drawing can show any of these. */
export const movesShape = (differences: ReadonlyArray<MapDifference>) =>
	differences.some((difference) => moveOf(difference) !== null);
