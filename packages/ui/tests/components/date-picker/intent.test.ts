import { instantAt, zonedMoment } from "@geonosis/ui/lib/calendar-day";
import { describe, expect, it } from "vitest";
import { dayLabel } from "../../../src/components/date-picker/intent";

const TODAY = "2026-10-07";

describe("instantAt", () => {
	it("is the inverse of zonedMoment across a DST change", () => {
		const instant = instantAt(
			"2026-03-29",
			{ hour: 9, minute: 0 },
			"Europe/Brussels",
		);
		expect(instant).toBe("2026-03-29T07:00:00.000Z");
		expect(zonedMoment(new Date(instant), "Europe/Brussels")).toEqual({
			day: "2026-03-29",
			time: { hour: 9, minute: 0 },
		});
	});
});

describe("dayLabel", () => {
	it.each([
		["2026-10-05", "2 days ago", "danger"],
		["2026-10-06", "yesterday", "danger"],
		["2026-10-07", "today", "neutral"],
		["2026-10-08", "tomorrow", "neutral"],
		["2026-10-13", "in 6 days", "neutral"],
		["2026-10-14", "Oct 14, 2026", "neutral"],
	] as const)("shows a deadline on %s as %j, %s", (day, label, tone) => {
		expect(dayLabel("deadline", day, TODAY)).toEqual({ label, tone });
	});

	it("shows an event day as a date with no tone", () => {
		expect(dayLabel("event", "2026-10-08", TODAY)).toEqual({
			label: "Oct 8, 2026",
			tone: "neutral",
		});
	});

	it("refuses a value that is not a day", () => {
		expect(() => dayLabel("event", "2026-10-08T09:00:00Z", TODAY)).toThrow();
	});
});
