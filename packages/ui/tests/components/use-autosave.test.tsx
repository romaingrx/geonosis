import {
	type UseAutosaveArgs,
	useAutosave,
} from "@geonosis/ui/components/save-status";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const DELAY = 1000;
const REFUSED = new Error("refused");

interface Deferred {
	resolve: () => void;
	reject: (error: Error) => void;
}

/** A save whose calls the test ends one at a time. */
function controlledSave() {
	const pending: Deferred[] = [];
	const save = vi.fn(
		(_value: string) =>
			new Promise<void>((resolve, reject) => {
				pending.push({ resolve, reject });
			}),
	);
	const settle = async (outcome: "resolve" | "reject") => {
		const next = pending.shift();
		if (next === undefined) throw new Error("No save is in progress.");
		await act(() => {
			if (outcome === "resolve") next.resolve();
			else next.reject(REFUSED);
			// A returned promise keeps the act scope open while the save settles.
			return Promise.resolve();
		});
	};
	return { save, settle };
}

function renderAutosave(
	save: (value: string) => Promise<void>,
	enabled = true,
) {
	return renderHook(
		(props: Pick<UseAutosaveArgs<string>, "value" | "enabled">) =>
			useAutosave({ ...props, save, delay: DELAY }),
		{ initialProps: { value: "opened", enabled } },
	);
}

async function wait(ms: number) {
	await act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});
}

describe("useAutosave", () => {
	it("saves a failed value again after the delay that the caller gives", async () => {
		const { save, settle } = controlledSave();
		const retryDelay = vi.fn((failures: number) =>
			failures < 3 ? failures * 100 : null,
		);
		const { result, rerender } = renderHook(
			({ value }) => useAutosave({ value, save, delay: DELAY, retryDelay }),
			{ initialProps: { value: "opened" } },
		);
		rerender({ value: "changed" });
		await wait(DELAY);
		await settle("reject");
		expect(result.current.status).toBe("failed");
		await wait(100);
		expect(save).toHaveBeenCalledTimes(2);
		await settle("reject");
		await wait(199);
		expect(save).toHaveBeenCalledTimes(2);
		await wait(1);
		expect(save).toHaveBeenCalledTimes(3);
		await settle("reject");
		expect(retryDelay).toHaveBeenLastCalledWith(3, REFUSED);
		await wait(60_000);
		expect(save).toHaveBeenCalledTimes(3);
	});

	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("counts the first value as saved", () => {
		const { save } = controlledSave();
		const { result } = renderAutosave(save);

		expect(result.current.status).toBe("saved");
		expect(save).not.toHaveBeenCalled();
	});

	it("saves the last value once, a delay after the last change", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);

		rerender({ value: "a", enabled: true });
		await wait(DELAY / 2);
		rerender({ value: "ab", enabled: true });
		expect(result.current.status).toBe("unsaved");
		await wait(DELAY);

		expect(save.mock.calls).toEqual([["ab"]]);
		expect(result.current.status).toBe("saving");
		await settle("resolve");
		expect(result.current.status).toBe("saved");
	});

	it("saves a change made during a save after that save ends", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "first", enabled: true });
		await wait(DELAY);

		rerender({ value: "second", enabled: true });
		await settle("resolve");
		expect(save.mock.calls).toEqual([["first"], ["second"]]);
		await settle("resolve");

		expect(result.current.status).toBe("saved");
	});

	it("reports a failed save with its error, and tries again on the next change", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "refused", enabled: true });
		await wait(DELAY);

		await settle("reject");
		expect(result.current).toMatchObject({ status: "failed", error: REFUSED });
		await wait(DELAY * 2);
		expect(save).toHaveBeenCalledTimes(1);

		rerender({ value: "fixed", enabled: true });
		expect(result.current.status).toBe("unsaved");
		await wait(DELAY);
		await settle("resolve");
		expect(result.current.status).toBe("saved");
	});

	it("stops its timer after a failed value changes back to the saved value", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "refused", enabled: true });
		await wait(DELAY);
		await settle("reject");

		rerender({ value: "opened", enabled: true });
		await wait(DELAY);

		expect(result.current.status).toBe("saved");
		expect(vi.getTimerCount()).toBe(0);
		expect(save).toHaveBeenCalledTimes(1);
	});

	it("saves a change made during a failed save after that save ends", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "refused", enabled: true });
		await wait(DELAY);

		rerender({ value: "changed", enabled: true });
		await wait(DELAY);
		await settle("reject");
		expect(result.current.status).toBe("unsaved");
		await wait(DELAY);

		expect(save.mock.calls).toEqual([["refused"], ["changed"]]);
		await settle("resolve");
		expect(result.current.status).toBe("saved");
	});

	it("holds the changes back while it is not enabled", async () => {
		const { save } = controlledSave();
		const { result, rerender } = renderAutosave(save, false);

		rerender({ value: "held", enabled: false });
		await wait(DELAY * 2);

		expect(save).not.toHaveBeenCalled();
		expect(result.current.status).toBe("unsaved");
	});

	it("holds back a change made during a save while it is not enabled", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "first", enabled: true });
		await wait(DELAY);

		rerender({ value: "held", enabled: false });
		await settle("resolve");
		await wait(DELAY * 2);
		expect(save.mock.calls).toEqual([["first"]]);
		expect(result.current.status).toBe("unsaved");

		rerender({ value: "held", enabled: true });
		await wait(DELAY);
		expect(save.mock.calls).toEqual([["first"], ["held"]]);
	});

	it("saves a held change when a flush during a save asks for it", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "first", enabled: true });
		await wait(DELAY);

		rerender({ value: "held", enabled: false });
		act(() => {
			void result.current.flush();
		});
		await settle("resolve");

		expect(save.mock.calls).toEqual([["first"], ["held"]]);
	});

	it("holds back a change made after a flush while it is not enabled", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "valid", enabled: true });
		act(() => {
			void result.current.flush();
		});

		rerender({ value: "", enabled: false });
		await settle("resolve");

		expect(save.mock.calls).toEqual([["valid"]]);
		expect(result.current.status).toBe("unsaved");
	});

	it("saves the flushed value when a held change follows it", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "first", enabled: true });
		await wait(DELAY);
		rerender({ value: "flushed", enabled: true });
		act(() => {
			void result.current.flush();
		});

		rerender({ value: "", enabled: false });
		await settle("resolve");
		await settle("resolve");

		expect(save.mock.calls).toEqual([["first"], ["flushed"]]);
	});

	it("does not save a flushed value again after a newer one", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "first", enabled: true });
		await wait(DELAY);
		rerender({ value: "flushed", enabled: true });
		act(() => {
			void result.current.flush();
		});
		rerender({ value: "newer", enabled: true });
		await settle("resolve");

		rerender({ value: "", enabled: false });
		await settle("resolve");

		expect(save.mock.calls).toEqual([["first"], ["newer"]]);
	});

	it("saves at once on a flush", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "now", enabled: true });

		let flushed = false;
		act(() => {
			void result.current.flush().then(() => {
				flushed = true;
			});
		});
		expect(save.mock.calls).toEqual([["now"]]);
		await settle("resolve");

		expect(flushed).toBe(true);
	});

	it("saves nothing after a cancel, and ignores the failure of the save in progress", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "refused", enabled: true });
		await wait(DELAY);
		rerender({ value: "dropped", enabled: true });

		let cancelled = false;
		act(() => {
			void result.current.cancel().then(() => {
				cancelled = true;
			});
		});
		await settle("reject");
		await wait(DELAY * 2);

		expect(cancelled).toBe(true);
		expect(save.mock.calls).toEqual([["refused"]]);
		expect(result.current.status).toBe("unsaved");
	});

	it("saves nothing when a cancel follows a flush during a save", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "first", enabled: true });
		await wait(DELAY);
		rerender({ value: "flushed", enabled: true });
		act(() => {
			void result.current.flush();
		});
		rerender({ value: "", enabled: false });

		act(() => {
			void result.current.cancel();
		});
		await settle("resolve");

		expect(save.mock.calls).toEqual([["first"]]);
	});

	it("saves a cancelled value when it comes back before another save", async () => {
		const { save } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "dropped", enabled: true });
		await act(() => result.current.cancel());
		rerender({ value: "next", enabled: true });
		rerender({ value: "dropped", enabled: true });
		await wait(DELAY);

		expect(save.mock.calls).toEqual([["dropped"]]);
	});

	it("saves a cancelled value when it comes back after another change", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender } = renderAutosave(save);
		rerender({ value: "dropped", enabled: true });
		await act(() => result.current.cancel());
		rerender({ value: "next", enabled: true });
		await wait(DELAY);
		await settle("resolve");

		rerender({ value: "dropped", enabled: true });
		await wait(DELAY);
		await settle("resolve");

		expect(save.mock.calls).toEqual([["next"], ["dropped"]]);
		expect(result.current.status).toBe("saved");
	});

	it("saves a waiting change at once when it unmounts", () => {
		const { save } = controlledSave();
		const { rerender, unmount } = renderAutosave(save);
		rerender({ value: "last", enabled: true });

		unmount();

		expect(save.mock.calls).toEqual([["last"]]);
	});

	it("saves a newer change once when it unmounts and the save in progress fails", async () => {
		const { save, settle } = controlledSave();
		const { rerender, unmount } = renderAutosave(save);
		rerender({ value: "a", enabled: true });
		await wait(DELAY);
		rerender({ value: "b", enabled: true });

		unmount();
		await settle("reject");
		expect(save.mock.calls).toEqual([["a"], ["b"]]);

		await settle("reject");
		await wait(DELAY * 2);
		expect(save).toHaveBeenCalledTimes(2);
	});

	it("saves a flushed value when it unmounts and the save in progress fails", async () => {
		const { save, settle } = controlledSave();
		const { result, rerender, unmount } = renderAutosave(save);
		rerender({ value: "first", enabled: true });
		await wait(DELAY);
		rerender({ value: "flushed", enabled: true });
		act(() => {
			result.current.flush().catch(() => undefined);
		});
		rerender({ value: "", enabled: false });

		unmount();
		await settle("reject");

		expect(save.mock.calls).toEqual([["first"], ["flushed"]]);
	});

	it("does not save a failed value again when it unmounts during the save", async () => {
		const { save, settle } = controlledSave();
		const { rerender, unmount } = renderAutosave(save);
		rerender({ value: "a", enabled: true });
		await wait(DELAY);

		unmount();
		await settle("reject");

		expect(save.mock.calls).toEqual([["a"]]);
	});

	it.each(["held", "cancelled", "failed", "saved"])(
		"saves nothing when it unmounts with a %s value",
		async (state) => {
			const { save, settle } = controlledSave();
			const { result, rerender, unmount } = renderAutosave(save);
			if (state !== "saved") {
				rerender({ value: "changed", enabled: state !== "held" });
			}
			if (state === "failed") {
				await wait(DELAY);
				await settle("reject");
			}
			if (state === "cancelled") await act(() => result.current.cancel());
			save.mockClear();

			unmount();

			expect(save).not.toHaveBeenCalled();
		},
	);
});
