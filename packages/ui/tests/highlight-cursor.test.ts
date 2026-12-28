import {
	createHighlightStore,
	stepHighlight,
	useHighlightCursor,
} from "@geonosis/ui/data-table";
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const shown = (id: string) => ({ id, hidden: false });
const hidden = (id: string) => ({ id, hidden: true });

const ITEMS = [shown("a"), shown("b"), shown("c")];

describe("stepHighlight", () => {
	it("starts on the first id in both directions", () => {
		expect(stepHighlight(ITEMS, undefined, "next")).toBe("a");
		expect(stepHighlight(ITEMS, undefined, "previous")).toBe("a");
	});

	it("starts on the first id when the highlighted id left the list", () => {
		expect(stepHighlight(ITEMS, "gone", "next")).toBe("a");
	});

	it("moves one id in each direction", () => {
		expect(stepHighlight(ITEMS, "b", "next")).toBe("c");
		expect(stepHighlight(ITEMS, "b", "previous")).toBe("a");
	});

	it("stops at both ends", () => {
		expect(stepHighlight(ITEMS, "c", "next")).toBe("c");
		expect(stepHighlight(ITEMS, "a", "previous")).toBe("a");
	});

	it("skips the hidden items", () => {
		const items = [shown("a"), hidden("b"), shown("c"), hidden("d")];

		expect(stepHighlight(items, "a", "next")).toBe("c");
		expect(stepHighlight(items, "c", "previous")).toBe("a");
		expect(stepHighlight(items, "c", "next")).toBe("c");
		expect(stepHighlight([hidden("a"), shown("b")], undefined, "next")).toBe(
			"b",
		);
	});

	it("goes on from a highlighted item that a closed group hides", () => {
		const items = [shown("a"), hidden("b"), hidden("c"), shown("d")];

		expect(stepHighlight(items, "b", "next")).toBe("d");
		expect(stepHighlight(items, "c", "previous")).toBe("a");
		expect(stepHighlight([shown("a"), hidden("b")], "b", "next")).toBe("a");
	});

	it("returns undefined for an empty list", () => {
		expect(stepHighlight([], undefined, "next")).toBeUndefined();
	});
});

describe("useHighlightCursor", () => {
	it("notifies subscribers once when highlight is called repeatedly with the same id", () => {
		const store = createHighlightStore();
		const listener = vi.fn();
		const unsubscribe = store.subscribe(listener);
		const { result } = renderHook(() => useHighlightCursor(store));

		for (let i = 0; i < 50; i += 1) {
			result.current.highlight("row-1");
		}
		expect(listener).toHaveBeenCalledTimes(1);

		result.current.highlight("row-2");
		expect(listener).toHaveBeenCalledTimes(2);
		unsubscribe();
	});
});
