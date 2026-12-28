import {
	FixedNow,
	useNow,
	useNowValue,
} from "@geonosis/ui/components/timezone";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("useNow", () => {
	beforeEach(() => {
		vi.useFakeTimers({ now: new Date("2026-10-15T23:59:30Z") });
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it("moves on to the next day while the page stays open", () => {
		const { result } = renderHook(() => useNow());
		expect(result.current.toISOString()).toBe("2026-10-15T23:59:30.000Z");

		act(() => {
			vi.advanceTimersByTime(60_000);
		});

		expect(result.current.toISOString()).toBe("2026-10-16T00:00:30.000Z");
	});

	it("runs one interval for every reader, and none without a reader", () => {
		const first = renderHook(() => useNow());
		const second = renderHook(() => useNow());
		expect(vi.getTimerCount()).toBe(1);

		act(() => {
			vi.advanceTimersByTime(60_000);
		});
		expect(second.result.current).toBe(first.result.current);

		first.unmount();
		second.unmount();
		expect(vi.getTimerCount()).toBe(0);
	});

	it("starts from the current time after a while without a reader", () => {
		renderHook(() => useNow()).unmount();
		vi.setSystemTime(new Date("2026-10-17T08:00:00Z"));

		const { result } = renderHook(() => useNow());

		expect(result.current.toISOString()).toBe("2026-10-17T08:00:00.000Z");
	});

	it("leaves the shared clock alone under FixedNow", () => {
		const fixedAt = new Date("2026-01-01T00:00:00Z");
		const fixed = renderHook(() => useNow(), {
			wrapper: ({ children }: { children: ReactNode }) => (
				<FixedNow now={fixedAt}>{children}</FixedNow>
			),
		});
		expect(fixed.result.current).toBe(fixedAt);
		vi.setSystemTime(new Date("2026-10-17T08:00:00Z"));

		const { result } = renderHook(() => useNow());

		expect(result.current.toISOString()).toBe("2026-10-17T08:00:00.000Z");
	});
});

describe("useNowValue", () => {
	beforeEach(() => {
		vi.useFakeTimers({ now: new Date("2026-10-15T23:59:30Z") });
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it("renders again only when the value changes", () => {
		let renders = 0;
		const { result } = renderHook(() => {
			renders += 1;
			return useNowValue((now) => now.getUTCDate());
		});
		expect(result.current).toBe(15);
		const initial = renders;

		act(() => {
			vi.advanceTimersByTime(25_000);
		});
		expect(renders).toBe(initial);

		act(() => {
			vi.advanceTimersByTime(10_000);
		});
		expect(result.current).toBe(16);
		expect(renders).toBe(initial + 1);
	});
});
