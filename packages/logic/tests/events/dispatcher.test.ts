import { EventDispatcher } from "@geonosis/logic/events";
import { describe, expect, it, vi } from "vitest";

type Event =
	| { kind: "a.fired"; value: number }
	| { kind: "b.fired"; note: string };

describe("EventDispatcher", () => {
	it("routes each dispatch to the handler registered for its kind", () => {
		const dispatcher = new EventDispatcher<Event>();
		const onA = vi.fn();
		const onB = vi.fn();
		dispatcher.on("a.fired", onA).on("b.fired", onB);

		dispatcher.dispatch({ kind: "a.fired", value: 1 });
		dispatcher.dispatch({ kind: "b.fired", note: "hi" });

		expect(onA).toHaveBeenCalledTimes(1);
		expect(onA).toHaveBeenCalledWith({ kind: "a.fired", value: 1 });
		expect(onB).toHaveBeenCalledTimes(1);
		expect(onB).toHaveBeenCalledWith({ kind: "b.fired", note: "hi" });
	});

	it("silently drops events whose kind has no handler — forward-compatible rollouts", () => {
		const dispatcher = new EventDispatcher<Event>();
		const onA = vi.fn();
		dispatcher.on("a.fired", onA);

		dispatcher.dispatch({ kind: "b.fired", note: "unknown to this client" });

		expect(onA).not.toHaveBeenCalled();
	});

	it("reports registered handlers via hasHandler", () => {
		const dispatcher = new EventDispatcher<Event>();
		dispatcher.on("a.fired", () => {});

		expect(dispatcher.hasHandler("a.fired")).toBe(true);
		expect(dispatcher.hasHandler("b.fired")).toBe(false);
	});

	it("last registration wins — callers opt into the newest handler without manual off()", () => {
		const dispatcher = new EventDispatcher<Event>();
		const first = vi.fn();
		const second = vi.fn();
		dispatcher.on("a.fired", first).on("a.fired", second);

		dispatcher.dispatch({ kind: "a.fired", value: 7 });

		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledTimes(1);
		expect(second).toHaveBeenCalledWith({ kind: "a.fired", value: 7 });
	});

	it("propagates handler exceptions so bugs in consumers surface loudly", () => {
		const dispatcher = new EventDispatcher<Event>();
		dispatcher.on("a.fired", () => {
			throw new Error("handler blew up");
		});

		expect(() => dispatcher.dispatch({ kind: "a.fired", value: 1 })).toThrow(
			"handler blew up",
		);
	});
});
