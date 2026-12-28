/**
 * Pure string formatters for the value primitives. Kept logic-only so
 * tests, CSV exports, copy-to-clipboard, and any future
 * non-React-rendering surface can reuse the exact display rules
 * without pulling React.
 */

import { i18n } from "@geonosis/i18n";
import { DEFAULT_FLOAT_DECIMALS } from "../constants";

const UNIT_FORMATS = {
	euro: { style: "currency", currency: "EUR" },
	kilometer: { style: "unit", unit: "kilometer" },
	millimeter: { style: "unit", unit: "millimeter" },
	minute: { style: "unit", unit: "minute" },
	percent: { style: "unit", unit: "percent" },
} as const satisfies Record<string, Intl.NumberFormatOptions>;

/** The unit of a quantity. `percent` takes the number of percent, `21`
 *  for "21%", where `formatPercent` takes the fraction `0.21`. */
export type Unit = keyof typeof UNIT_FORMATS;

function formatInUnit(
	value: number,
	options: Intl.NumberFormatOptions,
	unit: Unit | undefined,
): string {
	return new Intl.NumberFormat(i18n.locale || undefined, {
		...options,
		...(unit === undefined ? undefined : UNIT_FORMATS[unit]),
	}).format(value);
}

/** The symbol of a unit in the active locale, such as "km" or "€", for
 *  the suffix of an input. No unit gives no suffix. */
export function unitSymbol(unit: Unit | undefined): string | undefined {
	if (unit === undefined) return undefined;
	const symbol = new Intl.NumberFormat(
		i18n.locale || undefined,
		UNIT_FORMATS[unit],
	)
		.formatToParts(1)
		.find((part) => part.type === "unit" || part.type === "currency");
	if (symbol === undefined) {
		throw new Error(`Intl.NumberFormat gives no symbol for the unit ${unit}.`);
	}
	return symbol.value;
}

export interface FormatFloatOptions {
	value: number;
	decimals?: number;
	unit?: Unit;
}

/**
 * For display only. The separators follow the active locale, so `fr`
 * gives "1,50". Do not use the result as a wire value or as an input
 * value.
 */
export function formatFloat({
	value,
	decimals = DEFAULT_FLOAT_DECIMALS,
	unit,
}: FormatFloatOptions): string {
	return formatInUnit(
		value,
		{ minimumFractionDigits: decimals, maximumFractionDigits: decimals },
		unit,
	);
}

/** For display only, as `formatFloat`, with the default fraction digits
 *  of the unit: at most three for a plain number. */
export function formatNumber(value: number, unit?: Unit): string {
	return formatInUnit(value, {}, unit);
}

export interface FormatIntOptions {
	value: number;
	unit?: Unit;
	/** Set to `false` for a number that is a label, such as a year:
	 *  "2019", not "2,019". */
	grouping?: boolean;
}

/**
 * For display only, as `formatFloat`. The value is truncated, not
 * rounded.
 */
export function formatInt({
	value,
	unit,
	grouping = true,
}: FormatIntOptions): string {
	return formatInUnit(
		Math.trunc(value),
		{
			// Firefox 115 keeps the two fraction digits of a currency as the
			// minimum, above this maximum, and throws a RangeError.
			minimumFractionDigits: 0,
			maximumFractionDigits: 0,
			useGrouping: grouping,
		},
		unit,
	);
}

interface FormatPercentOptions {
	/** A fraction: `0.25` gives "25 %" in `fr`. */
	value: number;
	decimals?: number;
}

/** For display only, as `formatFloat`. */
export function formatPercent({
	value,
	decimals = 1,
}: FormatPercentOptions): string {
	return new Intl.NumberFormat(i18n.locale || undefined, {
		style: "percent",
		maximumFractionDigits: decimals,
	}).format(value);
}

/**
 * Format a boolean as a single visible glyph ("✓" / "−"). Same glyph
 * shape as `<NoValue />` for the falsy case so columns line up
 * vertically when mixed.
 */
export function formatBool(value: boolean): string {
	return value ? "✓" : "−";
}

export interface FormatCompactNumberOptions {
	value: number;
	/**
	 * Maximum number of significant digits in the formatted value.
	 * Defaults to 3 — "1.23k", "12.3k", "123k" all read cleanly without
	 * stretching the host element. Drop to 2 for very tight layouts
	 * (tab pills) or raise to 4 when the surface has the room.
	 */
	maximumSignificantDigits?: number;
}

/**
 * Compact, locale-aware integer/cardinality formatter for tab pills,
 * counters, and any "how many of these are there" surface where
 * "1,234,567" would steal too much real estate. Uses the platform's
 * `Intl.NumberFormat` with `notation: "compact"` so we get the
 * locale's idiomatic shape (`"1.2k"` / `"1,2 K"` / `"1.2万"`) rather
 * than baking English-only suffixes into the codebase.
 *
 * Numbers below 1000 are passed through verbatim — "847" already
 * reads as a count and compacting it to "847" gains nothing.
 *
 * Negative inputs flow through unchanged (so error indicators can pass
 * raw values), but the typical caller is a non-negative cardinality.
 */
export function formatCompactNumber({
	value,
	maximumSignificantDigits = 3,
}: FormatCompactNumberOptions): string {
	return new Intl.NumberFormat(i18n.locale || undefined, {
		notation: "compact",
		maximumSignificantDigits,
	}).format(value);
}

export interface FormatMoneyOptions {
	/** A decimal string, as the API carries amounts. */
	value: string;
	/** ISO 4217 code. */
	currency: string;
}

export function formatMoney({ value, currency }: FormatMoneyOptions): string {
	return new Intl.NumberFormat(i18n.locale || undefined, {
		style: "currency",
		currency,
	}).format(Number(value));
}

interface FormatCompactMoneyOptions {
	value: number;
	/** ISO 4217 code. */
	currency: string;
}

/** A short amount for an axis or a tile: "12 k €" in `fr`. */
export function formatCompactMoney({
	value,
	currency,
}: FormatCompactMoneyOptions): string {
	return new Intl.NumberFormat(i18n.locale || undefined, {
		style: "currency",
		currency,
		notation: "compact",
		maximumFractionDigits: 1,
	}).format(value);
}
