import { activeLocale } from "./date";

/** The currency or the percent sign around an amount that a user pastes. */
const UNIT = /^(?:€|EUR)\s*|\s*(?:€|EUR|%)$/giu;

/** A number whose digits are in groups of three: `10 000`, `1.234,56`.
 *  A dot or a comma opens a group only when another one follows. One alone is
 *  the decimal separator, unless `groupsByLocale` says otherwise. */
const GROUPED =
	/^(?<whole>-?\d{1,3}(?:(?<group>\s|[.,](?=.*[.,]))\d{3})(?:\k<group>\d{3})*)(?:(?!\k<group>)[.,](?<fraction>\d*))?$/u;

/** A whole number has no decimals, so one dot or comma can only group. */
const GROUPED_WHOLE = /^[1-9]\d{0,2}(?<group>[\s.,])\d{3}(?:\k<group>\d{3})*$/u;

const withoutGroups = (digits: string) => digits.replaceAll(/[^\d-]/gu, "");

function separatorOf(type: "decimal" | "group"): string {
	const part = new Intl.NumberFormat(activeLocale())
		.formatToParts(12_345.5)
		.find((candidate) => candidate.type === type);
	if (part === undefined)
		throw new Error(`Intl.NumberFormat gives no ${type} separator.`);
	return part.value;
}

/** Whether a text such as `1,234` is a thousand in the active locale, as the
 *  package shows it. In French the same text is a decimal. */
function groupsByLocale(text: string): boolean {
	const group = /^-?[1-9]\d{0,2}([.,])\d{3}$/u.exec(text)?.[1];
	return group !== undefined && group === separatorOf("group");
}

/** A typed decimal as the wire carries it: a blank is `null`, the unit and the
 *  group separators go, and a comma becomes a dot. Text that is not a number
 *  stays wrong, so a schema or the server refuses it. */
export function toWireDecimal(raw: string): string | null {
	const typed = raw.trim();
	if (typed === "") return null;
	// A unit alone is not a blank, so it stays wrong.
	const text = typed.replaceAll(UNIT, "") || typed;
	if (groupsByLocale(text)) return withoutGroups(text);
	const grouped = GROUPED.exec(text)?.groups;
	if (grouped?.whole === undefined) return text.replace(",", ".");
	const whole = withoutGroups(grouped.whole);
	return grouped.fraction ? `${whole}.${grouped.fraction}` : whole;
}

/** A decimal of the wire as a user types it: with the decimal separator of
 *  the active locale and without groups. `toWireDecimal` reads it back. */
export function fromWireDecimal(decimal: string): string {
	return decimal.replace(".", separatorOf("decimal"));
}

/** A typed whole number, as `toWireDecimal`: `125.000` is `125000`. */
export function toWireWholeNumber(raw: string): string | null {
	const text = raw.trim();
	if (text === "") return null;
	return GROUPED_WHOLE.test(text) ? withoutGroups(text) : text;
}
