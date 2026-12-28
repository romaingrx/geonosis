import { i18n } from "@geonosis/i18n";

/**
 * Format a byte count for display, in base-1024 steps. The locale
 * names the unit: "1.5 MB" in `en`, "1,5 Mo" in `fr`. A byte count
 * uses the long name, because the short `en` name is "byte".
 */
export function formatBytes(bytes: number): string {
	if (bytes < 1024) return formatUnit(bytes, "byte", "long", 0);
	if (bytes < 1024 * 1024) {
		return formatUnit(bytes / 1024, "kilobyte", "short", 0);
	}
	if (bytes < 1024 ** 3) {
		return formatUnit(bytes / 1024 ** 2, "megabyte", "short", 1);
	}
	return formatUnit(bytes / 1024 ** 3, "gigabyte", "short", 1);
}

function formatUnit(
	value: number,
	unit: "byte" | "kilobyte" | "megabyte" | "gigabyte",
	unitDisplay: "long" | "short",
	fractionDigits: number,
): string {
	return new Intl.NumberFormat(i18n.locale || undefined, {
		style: "unit",
		unit,
		unitDisplay,
		minimumFractionDigits: fractionDigits,
		maximumFractionDigits: fractionDigits,
	}).format(value);
}
