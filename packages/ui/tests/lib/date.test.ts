import {
	formatAbsoluteTime,
	formatClockTime,
	formatRelativeDay,
	formatRelativeTime,
	parseClockTime,
} from "@geonosis/ui/lib/date";
import { describe, expect, it } from "vitest";

describe("formatAbsoluteTime", () => {
	it("formats instants in the requested IANA timezone", () => {
		const value = "2026-06-06T12:30:00Z";

		expect(
			formatAbsoluteTime(value, {
				showTime: true,
				locale: "en-US",
				timeZone: "UTC",
			}),
		).toBe("Jun 6, 2026, 12:30 PM");
		expect(
			formatAbsoluteTime(value, {
				showTime: true,
				locale: "en-US",
				timeZone: "Europe/Zurich",
			}),
		).toBe("Jun 6, 2026, 2:30 PM");
	});

	it("formats absolute times with an explicit hour cycle", () => {
		const value = "2026-06-06T12:30:00Z";

		expect(
			formatAbsoluteTime(value, {
				showTime: true,
				locale: "en-US",
				timeZone: "UTC",
				timeFormat: "24h",
			}),
		).toBe("Jun 6, 2026, 12:30");
		expect(
			formatAbsoluteTime(value, {
				showTime: true,
				locale: "en-US",
				timeZone: "UTC",
				timeFormat: "12h",
			}),
		).toBe("Jun 6, 2026, 12:30 PM");
	});
});

describe("formatRelativeDay", () => {
	it("writes the day in lower case, as a relative time does", () => {
		expect([-6, -1, 0, 1, 5].map((days) => formatRelativeDay(days))).toEqual([
			"6 days ago",
			"yesterday",
			"today",
			"tomorrow",
			"in 5 days",
		]);
		expect(
			formatRelativeTime(
				"2026-10-14T12:00:00Z",
				new Date("2026-10-15T12:00:00Z"),
			),
		).toBe(formatRelativeDay(-1));
	});

	it("counts in the largest whole unit from a week", () => {
		expect(
			[-7, -10, 20, -45, 400].map((days) => formatRelativeDay(days)),
		).toEqual([
			"1 week ago",
			"1 week ago",
			"in 2 weeks",
			"1 month ago",
			"in 1 year",
		]);
	});
});

describe("formatClockTime", () => {
	it("follows the preferred hour cycle", () => {
		expect(formatClockTime({ hour: 14, minute: 5 }, "12h")).toBe("2:05 PM");
		expect(formatClockTime({ hour: 14, minute: 5 }, "24h")).toBe("14:05");
		expect(formatClockTime({ hour: 0, minute: 0 }, "24h")).toBe("00:00");
		expect(formatClockTime({ hour: 0, minute: 0 }, "12h")).toBe("12:00 AM");
	});
});

describe("parseClockTime", () => {
	it("accepts both notations regardless of the display format", () => {
		expect(parseClockTime("14:30")).toEqual({ hour: 14, minute: 30 });
		expect(parseClockTime("2:30 PM")).toEqual({ hour: 14, minute: 30 });
		expect(parseClockTime("2:30pm")).toEqual({ hour: 14, minute: 30 });
		expect(parseClockTime("12:15 am")).toEqual({ hour: 0, minute: 15 });
		expect(parseClockTime("12 p.m.")).toEqual({ hour: 12, minute: 0 });
		expect(parseClockTime("0905")).toEqual({ hour: 9, minute: 5 });
		expect(parseClockTime("9")).toEqual({ hour: 9, minute: 0 });
		expect(parseClockTime("14h30")).toEqual({ hour: 14, minute: 30 });
		expect(parseClockTime("9h")).toEqual({ hour: 9, minute: 0 });
		expect(parseClockTime("14 h 30")).toEqual({ hour: 14, minute: 30 });
		expect(parseClockTime("14.30")).toEqual({ hour: 14, minute: 30 });
		expect(parseClockTime("9 h")).toEqual({ hour: 9, minute: 0 });
	});

	it("rejects malformed and out-of-range text", () => {
		expect(parseClockTime("")).toBeNull();
		expect(parseClockTime("12:")).toBeNull();
		expect(parseClockTime("12.")).toBeNull();
		expect(parseClockTime("24:00")).toBeNull();
		expect(parseClockTime("13 pm")).toBeNull();
		expect(parseClockTime("0 am")).toBeNull();
		expect(parseClockTime("10:60")).toBeNull();
		expect(parseClockTime("noon")).toBeNull();
	});
});
