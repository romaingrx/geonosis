import { formatDuration } from "@geonosis/ui/lib/duration";
import { describe, expect, it } from "vitest";

describe("formatDuration", () => {
	it("returns 0s for zero", () => {
		expect(formatDuration(0)).toBe("0s");
	});

	it("returns 0s for negative durations", () => {
		expect(formatDuration(-1)).toBe("0s");
		expect(formatDuration(-1000)).toBe("0s");
	});

	it("returns 0s for non-finite values", () => {
		expect(formatDuration(Number.NaN)).toBe("0s");
		expect(formatDuration(Number.POSITIVE_INFINITY)).toBe("0s");
	});

	it("returns <1s for sub-second positive durations", () => {
		expect(formatDuration(1)).toBe("<1s");
		expect(formatDuration(500)).toBe("<1s");
		expect(formatDuration(999)).toBe("<1s");
	});

	it("formats sub-minute durations as seconds", () => {
		expect(formatDuration(1_000)).toBe("1s");
		expect(formatDuration(45_000)).toBe("45s");
		expect(formatDuration(59_999)).toBe("59s");
	});

	it("formats sub-hour durations as minutes + seconds (zero-padded)", () => {
		expect(formatDuration(60_000)).toBe("1m 00s");
		expect(formatDuration(192_500)).toBe("3m 12s");
		expect(formatDuration(3_599_000)).toBe("59m 59s");
	});

	it("formats hour-or-more durations as hours + minutes (zero-padded)", () => {
		expect(formatDuration(3_600_000)).toBe("1h 00m");
		expect(formatDuration(8_064_000)).toBe("2h 14m");
		// Seconds are dropped at hour-grain.
		expect(formatDuration(3_660_000)).toBe("1h 01m");
	});

	it("floors fractional ms (does not round) above the 1-second boundary", () => {
		// 999ms is sub-second → "<1s" (covered above); the floor behaviour
		// matters for the seconds segment of the >1s output.
		expect(formatDuration(59_500)).toBe("59s");
		expect(formatDuration(192_999)).toBe("3m 12s");
	});

	it("drops the seconds at minute precision", () => {
		expect(formatDuration(0, "minute")).toBe("0m");
		expect(formatDuration(30_000, "minute")).toBe("<1m");
		expect(formatDuration(2_700_000, "minute")).toBe("45m");
		expect(formatDuration(10_800_000, "minute")).toBe("3h 00m");
	});
});
