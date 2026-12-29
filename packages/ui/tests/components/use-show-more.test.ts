import { useShowMore } from "@geonosis/ui/components/show-more";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

const ITEMS = ["a", "b", "c", "d", "e"];

describe("useShowMore", () => {
	it("shows the first items, then every item, then the first again", () => {
		const { result } = renderHook(() => useShowMore(ITEMS, 2));

		expect(result.current.shown).toEqual(["a", "b"]);
		expect(result.current.hidden).toBe(3);

		act(() => result.current.toggle());
		expect(result.current.shown).toEqual(ITEMS);
		expect(result.current.expanded).toBe(true);

		act(() => result.current.toggle());
		expect(result.current.shown).toEqual(["a", "b"]);
	});

	it("keeps the items that pass a test", () => {
		const { result } = renderHook(() =>
			useShowMore(ITEMS, (item) => item !== "c"),
		);

		expect(result.current.shown).toEqual(["a", "b", "d", "e"]);
		expect(result.current.hidden).toBe(1);
	});

	it("hides nothing in a short list", () => {
		const { result } = renderHook(() => useShowMore(ITEMS, 10));

		expect(result.current.shown).toEqual(ITEMS);
		expect(result.current.hidden).toBe(0);
	});
});
