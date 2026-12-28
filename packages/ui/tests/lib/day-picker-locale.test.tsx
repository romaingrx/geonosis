import { i18n } from "@geonosis/i18n";
import { activateLocale } from "@geonosis/i18n/activate";
import { Calendar } from "@geonosis/ui/calendar";
import { dayPickerLocale } from "@geonosis/ui/lib/day-picker-locale";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

describe("dayPickerLocale", () => {
	afterEach(() => activateLocale("en"));

	it.each([
		{ locale: "en", firstDay: "Sunday" },
		{ locale: "fr", firstDay: "lundi" },
	] as const)(
		"starts the $locale week on $firstDay",
		async ({ locale, firstDay }) => {
			await activateLocale(locale);
			render(
				<Calendar locale={dayPickerLocale()} month={new Date(2026, 8, 1)} />,
			);
			// react-day-picker hides the weekday row from assistive technology.
			const [first] = screen.getAllByRole("columnheader", { hidden: true });
			expect(first).toHaveAttribute("aria-label", firstDay);
		},
	);

	it("fails on a locale without a calendar locale", () => {
		i18n.loadAndActivate({ locale: "de", messages: {} });
		expect(() => dayPickerLocale()).toThrow('No calendar locale for "de".');
	});
});
