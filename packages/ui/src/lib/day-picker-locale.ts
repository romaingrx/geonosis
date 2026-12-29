import { i18n, isLocale, type Locale } from "@geonosis/i18n";
import type { DayPickerProps } from "react-day-picker";
// The `react-day-picker/locale` barrel loads about 95 locales: 0.5 s per test file.
import { enUS } from "react-day-picker/locale/en-US";
import { fr } from "react-day-picker/locale/fr";
import type { WeekStart } from "./calendar-day";

type DayPickerLocale = NonNullable<DayPickerProps["locale"]>;

const labelEnglishDay = enUS.labels?.labelDayButton;
if (typeof labelEnglishDay !== "function") {
	throw new TypeError("react-day-picker has no English day button label.");
}

/** The English name of a day button says "March 29th", and the button shows
 *  "29". The name must hold the text that the button shows (WCAG 2.5.3), so
 *  the English name drops the ordinal. */
const en: DayPickerLocale = {
	...enUS,
	labels: {
		...enUS.labels,
		labelDayButton: (date, modifiers, options, dateLib) =>
			labelEnglishDay(date, modifiers, options, dateLib).replace(
				/\b(\d+)(?:st|nd|rd|th)\b/,
				"$1",
			),
	},
};

const DAY_PICKER_LOCALES: Record<Locale, DayPickerLocale> = { en, fr };

/** `<Calendar>` falls back to `enUS`, so every caller must pass this.
 *  The locale also sets the first day of the week. */
export function dayPickerLocale(): DayPickerLocale {
	const locale = i18n.locale;
	if (!isLocale(locale)) {
		throw new Error(`No calendar locale for "${locale}".`);
	}
	return DAY_PICKER_LOCALES[locale];
}

/** The first day of the week in the UI language. */
export function localeWeekStart(): WeekStart {
	return dayPickerLocale().options?.weekStartsOn ?? 0;
}
