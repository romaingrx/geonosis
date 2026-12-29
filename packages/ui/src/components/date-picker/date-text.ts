import { i18n } from "@geonosis/i18n";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { type CalendarDay, dayToDate } from "../../lib/calendar-day";
import { activeLocale, toIsoDate } from "../../lib/date";

type DateField = "day" | "month" | "year";

const NUMERIC: Intl.DateTimeFormatOptions = {
	day: "2-digit",
	month: "2-digit",
	year: "numeric",
};

const FIELD_TOKENS: Record<DateField, MessageDescriptor> = {
	day: msg({ message: "dd", context: "date field pattern" }),
	month: msg({ message: "mm", context: "date field pattern" }),
	year: msg({ message: "yyyy", context: "date field pattern" }),
};

function numericParts(): Intl.DateTimeFormatPart[] {
	return new Intl.DateTimeFormat(activeLocale(), NUMERIC).formatToParts(
		new Date(2000, 11, 31),
	);
}

function fieldOrder(): DateField[] {
	return numericParts()
		.map((part) => part.type)
		.filter(
			(type): type is DateField =>
				type === "day" || type === "month" || type === "year",
		);
}

/** "15/04/2019" in French, "04/15/2019" in US English. */
export function formatDateText(day: CalendarDay): string {
	return new Intl.DateTimeFormat(activeLocale(), NUMERIC).format(
		dayToDate(day),
	);
}

/** "dd/mm/yyyy" in the field order and the separator of the locale. */
export function dateTextPattern(): string {
	return numericParts()
		.map((part) =>
			part.type === "day" || part.type === "month" || part.type === "year"
				? i18n._(FIELD_TOKENS[part.type])
				: part.value,
		)
		.join("");
}

/**
 * Splits the text into the fields of the locale order. A phone keypad
 * has no separator, so a run of 4, 6 or 8 digits is cut into a 2-digit
 * day, a 2-digit month and the year.
 */
function splitDateText(text: string): string[] {
	const trimmed = text.trim();
	if (!/^\d{4}(\d{2}){0,2}$/.test(trimmed)) {
		return trimmed.split(/\D+/).filter(Boolean);
	}
	const order =
		trimmed.length === 4
			? fieldOrder().filter((field) => field !== "year")
			: fieldOrder();
	let rest = trimmed;
	return order.map((field, index) => {
		const size =
			field === "year" ? rest.length - 2 * (order.length - index - 1) : 2;
		const part = rest.slice(0, size);
		rest = rest.slice(size);
		return part;
	});
}

/**
 * Reads a typed day in the field order of the locale, or an ISO
 * `2019-04-15`. Without a year, the day falls in the year of `today`.
 * A two-digit year is in this century unless that is more than 20 years
 * ahead.
 */
export function parseDateText(
	text: string,
	today: CalendarDay,
): CalendarDay | null {
	const parts = splitDateText(text);
	const currentYear = dayToDate(today).getFullYear();
	const fields: Record<DateField, number> = {
		day: 0,
		month: 0,
		year: currentYear,
	};
	if (parts.length === 3 && parts[0]?.length === 4) {
		fields.year = Number(parts[0]);
		fields.month = Number(parts[1]);
		fields.day = Number(parts[2]);
	} else if (parts.length === 2 || parts.length === 3) {
		const order =
			parts.length === 3
				? fieldOrder()
				: fieldOrder().filter((field) => field !== "year");
		for (const [index, field] of order.entries()) {
			fields[field] = Number(parts[index]);
		}
		// Without a year in the order, the index is -1 and no part matches.
		const yearText = parts[order.indexOf("year")];
		if (yearText !== undefined && yearText.length !== 4) {
			if (yearText.length > 2) return null;
			fields.year += 2000;
			if (fields.year > currentYear + 20) fields.year -= 100;
		}
	} else {
		return null;
	}
	const date = new Date(fields.year, fields.month - 1, fields.day);
	const exists =
		date.getFullYear() === fields.year &&
		date.getMonth() === fields.month - 1 &&
		date.getDate() === fields.day;
	return exists ? toIsoDate(date) : null;
}
