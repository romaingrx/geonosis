import {
	extendSelection,
	type HighlightItem,
	type Selection,
	selectAllItems,
	selectionOf,
	selectRangeTo,
	type ShownList,
	shownSelection,
	toggleItem,
} from "@geonosis/ui/data-table";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

const shown = (id: string): HighlightItem => ({ id, hidden: false });
const hidden = (id: string): HighlightItem => ({ id, hidden: true });

const ITEMS = ["a", "b", "c", "d", "e"].map((id) => shown(id));
const VIEW = "view";
const LIST: ShownList = { view: VIEW, items: ITEMS };
const NONE = null;

const ids = (selection: Selection | null) =>
	[...(selection?.ids ?? [])].toSorted();

describe("selection", () => {
	it("toggles one item in, and out again to no selection", () => {
		const on = toggleItem(NONE, VIEW, "b");
		expect(ids(on)).toEqual(["b"]);
		expect(toggleItem(on, VIEW, "b")).toBeNull();
	});

	it("grows the range with Shift steps and shrinks it on a step back", () => {
		const one = extendSelection(LIST, NONE, "b", "c");
		expect(ids(one)).toEqual(["b", "c"]);
		const two = extendSelection(LIST, one, "c", "d");
		expect(ids(two)).toEqual(["b", "c", "d"]);
		const back = extendSelection(LIST, two, "d", "c");
		expect(ids(back)).toEqual(["b", "c"]);
	});

	it("grows the range across the anchor", () => {
		const down = extendSelection(LIST, NONE, "c", "d");
		const up = extendSelection(
			LIST,
			extendSelection(LIST, down, "d", "c"),
			"c",
			"b",
		);
		expect(ids(up)).toEqual(["b", "c"]);
	});

	it("keeps the toggled items when a new range starts elsewhere", () => {
		const toggled = toggleItem(NONE, VIEW, "a");
		// The highlight moved to `d` with a plain step, so a new range starts.
		const range = extendSelection(LIST, toggled, "d", "e");
		expect(ids(range)).toEqual(["a", "d", "e"]);
	});

	it("selects the range from the last toggled item on a Shift click", () => {
		const toggled = toggleItem(NONE, VIEW, "b");
		expect(ids(selectRangeTo(LIST, toggled, "d"))).toEqual(["b", "c", "d"]);
		expect(ids(selectRangeTo(LIST, NONE, "d"))).toEqual(["d"]);
		// No selection keeps no anchor.
		const none = toggleItem(toggled, VIEW, "b");
		expect(ids(selectRangeTo(LIST, none, "d"))).toEqual(["d"]);
	});

	it("never selects a hidden item", () => {
		const items = [shown("a"), hidden("b"), shown("c")];
		expect(ids(selectAllItems({ view: VIEW, items }))).toEqual(["a", "c"]);
		expect(
			ids(
				selectRangeTo({ view: VIEW, items }, toggleItem(NONE, VIEW, "a"), "c"),
			),
		).toEqual(["a", "c"]);
	});

	it("reads a selection of another view as no selection", () => {
		const selected = toggleItem(NONE, VIEW, "a");
		expect(ids(selectionOf(selected, VIEW))).toEqual(["a"]);
		expect(selectionOf(selected, "other")).toBeNull();
	});

	it("keeps only the rendered items, and ends a range that lost its anchor", () => {
		const range = extendSelection(LIST, toggleItem(NONE, VIEW, "e"), "b", "c");
		const kept = shownSelection(range, {
			view: VIEW,
			items: ["c", "d", "e"].map((id) => shown(id)),
		});
		expect(ids(kept)).toEqual(["c", "e"]);
		expect(kept?.range).toBeNull();
		expect(shownSelection(range, { view: VIEW, items: [] })).toBeNull();
	});
});

type Command =
	| { kind: "toggle"; id: string }
	| { kind: "extend"; from: string; to: string }
	| { kind: "click"; to: string }
	| { kind: "all" }
	| { kind: "clear" };

const id = fc.constantFrom(...ITEMS.map((item) => item.id));
const command: fc.Arbitrary<Command> = fc.oneof(
	id.map((target) => ({ kind: "toggle", id: target }) as const),
	fc.tuple(id, fc.constantFrom(-1, 1)).map(([from, step]) => {
		const index = ITEMS.findIndex((item) => item.id === from);
		const to = ITEMS[Math.min(ITEMS.length - 1, Math.max(0, index + step))];
		if (to === undefined) throw new Error("No item at the step.");
		return { kind: "extend", from, to: to.id } as const;
	}),
	id.map((to) => ({ kind: "click", to }) as const),
	fc.constant({ kind: "all" } as const),
	fc.constant({ kind: "clear" } as const),
);

function run(selection: Selection | null, step: Command): Selection | null {
	switch (step.kind) {
		case "toggle":
			return toggleItem(selection, VIEW, step.id);
		case "extend":
			return extendSelection(LIST, selection, step.from, step.to);
		case "click":
			return selectRangeTo(LIST, selection, step.to);
		case "all":
			return selectAllItems(LIST);
		case "clear":
			return null;
		default:
			return step satisfies never;
	}
}

describe("selection model", () => {
	it("holds one item of the list or more, and a range always holds its anchor and head", async () => {
		await fc.assert(
			fc.property(fc.array(command, { maxLength: 30 }), (commands) => {
				const known = new Set(ITEMS.map((item) => item.id));
				commands.reduce<Selection | null>((before, step) => {
					const after = run(before, step);
					if (after !== null) expect(after.ids.size).toBeGreaterThan(0);
					expect(ids(after).every((item) => known.has(item))).toBe(true);
					if (step.kind === "toggle") {
						expect(ids(after).includes(step.id)).toBe(
							!ids(before).includes(step.id),
						);
					}
					if (step.kind === "extend" || step.kind === "click") {
						if (after === null) throw new Error("A range selects its end.");
						const { range, ids: held } = after;
						expect(range && held.has(range.anchor)).toBe(true);
						expect(range && held.has(range.head)).toBe(true);
						// A range only adds to the selection before it.
						expect(
							[...(range?.base ?? [])].every((item) => held.has(item)),
						).toBe(true);
					}
					return after;
				}, NONE);
			}),
		);
	});

	it("comes back to the selection before a range when the range steps back to its anchor", async () => {
		await fc.assert(
			fc.property(
				fc.array(command, { maxLength: 10 }),
				fc.integer({ min: 0, max: ITEMS.length - 2 }),
				fc.integer({ min: 1, max: ITEMS.length - 1 }),
				(commands, start, steps) => {
					const ran = commands.reduce<Selection | null>(
						(selection, step) => run(selection, step),
						NONE,
					);
					const before = ran && { ...ran, range: null };
					const anchor = ITEMS[start]?.id;
					if (anchor === undefined) throw new Error("No anchor.");
					const down = ITEMS.slice(start + 1, start + 1 + steps).map(
						(item) => item.id,
					);
					const walk = [...down, ...down.toReversed().slice(1), anchor];
					let selection: Selection | null = before;
					let head = anchor;
					for (const next of walk) {
						selection = extendSelection(LIST, selection, head, next);
						head = next;
					}
					expect(ids(selection)).toEqual(
						[...new Set([...ids(before), anchor])].toSorted(),
					);
				},
			),
		);
	});
});
