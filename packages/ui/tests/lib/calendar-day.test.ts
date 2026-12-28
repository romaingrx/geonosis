import { addDays, weekOf } from "@geonosis/ui/lib/calendar-day";
import { describe, expect, it } from "vitest";

describe("addDays", () => {
	it("crosses a month and a year", () => {
		expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
		expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
	});
});

describe("weekOf", () => {
	// 2026-11-10 is a Tuesday.
	it("starts the week on Monday", () => {
		const week = weekOf("2026-11-10", 1);
		expect(week.first).toBe("2026-11-09");
		expect(week.last).toBe("2026-11-15");
		expect(week.days).toHaveLength(7);
	});

	it("starts the week on Sunday", () => {
		expect(weekOf("2026-11-10", 0).first).toBe("2026-11-08");
	});

	it("keeps a day that is the first day of its week", () => {
		expect(weekOf("2026-11-09", 1).first).toBe("2026-11-09");
		expect(weekOf("2026-11-15", 1).first).toBe("2026-11-09");
	});

	it("gives the seven days across the end of a month", () => {
		expect(weekOf("2026-10-28", 1).days).toEqual([
			"2026-10-26",
			"2026-10-27",
			"2026-10-28",
			"2026-10-29",
			"2026-10-30",
			"2026-10-31",
			"2026-11-01",
		]);
	});
});
