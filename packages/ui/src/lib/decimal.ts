import { activeLocale } from "./date";

/** The currency or the percent sign around an amount that a user pastes. */
const UNIT = /^(?:€|EUR)\s*|\s*(?:€|EUR|%)$/giu;

/** A number whose digits are in groups of three: `10 000`, `1.234,56`.
 *  One dot or comma alone is the decimal separator, so a dot or a comma
 *  opens a group only when another one follows. */
const GROUPED =
	/^(?<whole>-?\d{1,3}(?:(?<group>\s|[.,](?=.*[.,]))\d{3})(?:\k<group>\d{3})*)(?:(?!\k<group>)[.,](?<fraction>\d*))?$/u;

/** A whole number has no decimals, so one dot or comma can only group. */
const GROUPED_WHOLE = /^[1-9]\d{0,2}(?<group>[\s.,])\d{3}(?:\k<group>\d{3})*$/u;

const withoutGroups = (digits: string) => digits.replaceAll(/[^\d-]/gu, "");

/** A typed decimal as the wire carries it: a blank is `null`, the unit and the
 *  group separators go, and a comma becomes a dot. Text that is not a number
 *  stays wrong, so a schema or the server refuses it. */
export function toWireDecimal(raw: string): string | null {
	const typed = raw.trim();
	if (typed === "") return null;
	// A unit alone is not a blank, so it stays wrong.
	const text = typed.replaceAll(UNIT, "") || typed;
	const grouped = GROUPED.exec(text)?.groups;
	if (grouped?.whole === undefined) return text.replace(",", ".");
	const whole = withoutGroups(grouped.whole);
	return grouped.fraction ? `${whole}.${grouped.fraction}` : whole;
}

/** A decimal of the wire as a user types it: with the decimal separator of
 *  the active locale and without groups. `toWireDecimal` reads it back. */
export function fromWireDecimal(decimal: string): string {
	const separator = new Intl.NumberFormat(activeLocale())
		.formatToParts(0.5)
		.find((part) => part.type === "decimal");
	if (separator === undefined)
		throw new Error("Intl.NumberFormat gives no decimal separator.");
	return decimal.replace(".", separator.value);
}

/** A typed whole number, as `toWireDecimal`: `125.000` is `125000`. */
export function toWireWholeNumber(raw: string): string | null {
	const text = raw.trim();
	if (text === "") return null;
	return GROUPED_WHOLE.test(text) ? withoutGroups(text) : text;
}
