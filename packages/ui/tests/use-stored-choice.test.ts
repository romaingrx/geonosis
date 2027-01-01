import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useStoredChoice } from "../src/hooks/use-stored-choice";

const COLORS = ["red", "blue"] as const;
const open = () => renderHook(() => useStoredChoice("color", COLORS)).result;

beforeEach(() => {
	localStorage.clear();
	return () => vi.restoreAllMocks();
});

describe("useStoredChoice", () => {
	it("starts with the first choice, and remembers another one", () => {
		const first = open();
		expect(first.current[0]).toBe("red");
		act(() => first.current[1]("blue"));
		expect(first.current[0]).toBe("blue");
		expect(open().current[0]).toBe("blue");
	});

	it("ignores a stored value that is no choice any more", () => {
		localStorage.setItem("color", "green");
		expect(open().current[0]).toBe("red");
	});

	it("still works without a storage", () => {
		vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
			throw new DOMException("blocked", "SecurityError");
		});
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new DOMException("blocked", "SecurityError");
		});
		const choice = open();
		act(() => choice.current[1]("blue"));
		expect(choice.current[0]).toBe("blue");
	});
});
