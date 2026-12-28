import { activateLocale } from "@geonosis/i18n/activate";
import { afterEach, describe, expect, it } from "vitest";
import {
	dateTextPattern,
	formatDateText,
	parseDateText,
} from "../../../src/components/date-picker/date-text";

const TODAY = "2026-10-07";

describe("parseDateText", () => {
	afterEach(() => activateLocale("en"));

	it.each([
		["04/15/2019", "2019-04-15"],
		["4/5/19", "2019-04-05"],
		["4-15", "2026-04-15"],
		["2019-04-15", "2019-04-15"],
		["12/31/50", "1950-12-31"],
		["12/31/46", "2046-12-31"],
		["0415", "2026-04-15"],
		["041519", "2019-04-15"],
		["04152019", "2019-04-15"],
	])("reads %s in the US order", (text, day) => {
		expect(parseDateText(text, TODAY)).toBe(day);
	});

	it("reads the day first in French", async () => {
		await activateLocale("fr");
		expect(parseDateText("15/04/2019", TODAY)).toBe("2019-04-15");
		expect(parseDateText("15.4", TODAY)).toBe("2026-04-15");
		expect(parseDateText("15042019", TODAY)).toBe("2019-04-15");
	});

	it.each(["02/30/2026", "13/01/2026", "04/15/201", "15", "", "next week"])(
		"refuses %j",
		(text) => {
			expect(parseDateText(text, TODAY)).toBeNull();
		},
	);
});

describe("formatDateText", () => {
	afterEach(() => activateLocale("en"));

	it("writes the day in the locale order", async () => {
		expect(formatDateText("2019-04-15")).toBe("04/15/2019");
		expect(dateTextPattern()).toBe("mm/dd/yyyy");
		await activateLocale("fr");
		expect(formatDateText("2019-04-15")).toBe("15/04/2019");
		expect(dateTextPattern()).toBe("jj/mm/aaaa");
	});
});
