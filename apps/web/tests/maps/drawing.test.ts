import type { MapDifference, MapShape } from "@geonosis/logic/maps";
import { describe, expect, it } from "vitest";
import {
	type Drawing,
	drawDifference,
	drawingAt,
	drawMap,
} from "../../src/features/maps/drawing";
import { BOX, layoutDrawing } from "../../src/features/maps/layout";

const part = (id: string, uses: string[] = [], calls: string[] = []) => ({
	id,
	purpose: id,
	owner: "ada",
	uses,
	calls,
	promises: [],
});

const SHAPE: MapShape = {
	parts: [part("checkout", ["stock"], ["stripe"]), part("stock")],
	systems: [{ id: "stripe", purpose: "Takes the payments" }],
};

const DIFFERENCES: MapDifference[] = [
	{ kind: "part_added", part: "delivery" },
	{ kind: "link_added", from: "checkout", to: "delivery" },
	{ kind: "link_removed", from: "checkout", to: "stock" },
];

const names = ({ boxes, lines }: Drawing) => ({
	boxes: boxes.map(({ id, mark }) => `${id} ${mark}`),
	lines: lines.map(({ from, to, mark }) => `${from} ${to} ${mark}`),
});

const sorted = (shape: MapShape) => {
	const { boxes, lines } = names(drawDifference(shape, DIFFERENCES));
	return { boxes: boxes.toSorted(), lines: lines.toSorted() };
};

describe("drawDifference", () => {
	it("marks what a change adds and removes", () => {
		expect(names(drawDifference(SHAPE, DIFFERENCES))).toEqual({
			boxes: ["checkout same", "stock same", "stripe same", "delivery added"],
			lines: [
				"checkout stock removed",
				"checkout stripe same",
				"checkout delivery added",
			],
		});
	});

	it("draws the same when the saved map already holds the change", () => {
		const merged: MapShape = {
			parts: [
				part("checkout", ["delivery"], ["stripe"]),
				part("stock"),
				part("delivery"),
			],
			systems: SHAPE.systems,
		};
		expect(sorted(merged)).toEqual(sorted(SHAPE));
	});

	it("draws both ends of a link without a saved map", () => {
		const empty = { parts: [], systems: [] };
		expect(
			names(
				drawDifference(empty, [{ kind: "link_added", from: "a", to: "b" }]),
			),
		).toEqual({ boxes: ["a same", "b same"], lines: ["a b added"] });
	});
});

describe("the kind of what a change adds", () => {
	it("is unknown until the saved map has it", () => {
		const { boxes, lines } = drawDifference(SHAPE, [
			{ kind: "part_added", part: "bank" },
			{ kind: "link_added", from: "checkout", to: "bank" },
		]);
		expect(boxes.at(-1)).toEqual({
			id: "bank",
			kind: "unknown",
			mark: "added",
		});
		expect(lines.at(-1)).toHaveProperty("kind", "unknown");
	});
});

describe("drawingAt", () => {
	const drawing = drawDifference(SHAPE, DIFFERENCES);

	it("shows the map before the change", () => {
		expect(drawingAt(drawing, "before")).toEqual(drawMap(SHAPE));
	});

	it("shows the map after the change", () => {
		expect(names(drawingAt(drawing, "after"))).toEqual({
			boxes: ["checkout same", "stock same", "stripe same", "delivery same"],
			lines: ["checkout stripe same", "checkout delivery same"],
		});
	});

	it("leaves out a line whose part is gone", () => {
		const without = drawDifference(SHAPE, [
			{ kind: "part_removed", part: "stock" },
		]);
		expect(names(drawingAt(without, "after")).lines).toEqual([
			"checkout stripe same",
		]);
	});
});

describe("layoutDrawing", () => {
	it("puts a part above what it uses, with every box inside the drawing", () => {
		const { boxes, lines, width, height } = layoutDrawing(drawMap(SHAPE));
		const top = (id: string) => boxes.find((box) => box.id === id)?.top ?? 0;
		expect(top("checkout")).toBeLessThan(top("stock"));
		for (const { left, top: y } of boxes) {
			expect(left).toBeGreaterThanOrEqual(0);
			expect(y).toBeGreaterThanOrEqual(0);
			expect(left + BOX.width).toBeLessThanOrEqual(width);
			expect(y + BOX.height).toBeLessThanOrEqual(height);
		}
		for (const { points } of lines) {
			expect(points.length).toBeGreaterThanOrEqual(2);
		}
	});

	it("draws parts that use each other", () => {
		const loop = { parts: [part("a", ["b"]), part("b", ["a"])], systems: [] };
		expect(layoutDrawing(drawMap(loop)).lines).toHaveLength(2);
	});

	it("draws an empty map", () => {
		expect(layoutDrawing({ boxes: [], lines: [] }).boxes).toEqual([]);
	});
});
