import { activateLocale } from "@geonosis/i18n/activate";
import { DEFAULT_FLOAT_DECIMALS } from "@geonosis/ui/constants";
import {
	formatBool,
	formatCompactNumber,
	formatFloat,
	formatInt,
	formatNumber,
	unitSymbol,
} from "@geonosis/ui/value";
import { afterEach, describe, expect, it } from "vitest";

describe("formatFloat", () => {
	it("uses DEFAULT_FLOAT_DECIMALS when no decimals override is supplied", () => {
		expect(formatFloat({ value: 0.946612 })).toBe(
			(0.946612).toFixed(DEFAULT_FLOAT_DECIMALS),
		);
	});

	it("respects a per-call decimals override", () => {
		expect(formatFloat({ value: 1.23456, decimals: 2 })).toBe("1.23");
		expect(formatFloat({ value: 1.23456, decimals: 0 })).toBe("1");
	});

	it("appends the unit when supplied", () => {
		expect(formatFloat({ value: -7.81, decimals: 2, unit: "millimeter" })).toBe(
			"-7.81 mm",
		);
		expect(formatFloat({ value: 0, decimals: 1 })).toBe("0.0");
	});
});

describe("formatFloat in the active locale", () => {
	afterEach(() => activateLocale("en"));

	it.each([
		{ locale: "en", expected: "1.50" },
		{ locale: "fr", expected: "1,50" },
	] as const)(
		"uses the $locale decimal separator",
		async ({ locale, expected }) => {
			await activateLocale(locale);
			expect(formatFloat({ value: 1.5, decimals: 2 })).toBe(expected);
		},
	);
});

describe("formatNumber in the active locale", () => {
	afterEach(() => activateLocale("en"));

	it.each([
		{ locale: "en", expected: "12.346" },
		{ locale: "fr", expected: "12,346" },
	] as const)(
		"keeps at most three fraction digits in $locale",
		async ({ locale, expected }) => {
			await activateLocale(locale);
			expect(formatNumber(12.3456)).toBe(expected);
		},
	);

	it("drops trailing zeros", () => {
		expect(formatNumber(20)).toBe("20");
	});
});

describe("formatInt", () => {
	it("renders integers without a decimal portion", () => {
		expect(formatInt({ value: 42 })).toBe("42");
		expect(formatInt({ value: -3 })).toBe("-3");
	});

	it("truncates fractional inputs (defensive — should never receive them)", () => {
		expect(formatInt({ value: 1.9 })).toBe("1");
	});

	it("appends the unit when supplied", () => {
		expect(formatInt({ value: 5, unit: "kilometer" })).toBe("5 km");
	});

	it("does not group the digits of a label such as a year", () => {
		expect(formatInt({ value: 2019, grouping: false })).toBe("2019");
	});
});

describe("formatInt in the active locale", () => {
	afterEach(() => activateLocale("en"));

	it.each([
		{ locale: "en", expected: "123,456 km" },
		{ locale: "fr", expected: "123\u202F456\u202Fkm" },
	] as const)(
		"uses the $locale group separator",
		async ({ locale, expected }) => {
			await activateLocale(locale);
			expect(formatInt({ value: 123_456, unit: "kilometer" })).toBe(expected);
		},
	);
});

describe("a unit in the active locale", () => {
	afterEach(() => activateLocale("en"));

	it.each([
		{ locale: "en", expected: "21.00%" },
		{ locale: "fr", expected: "21,00\u00A0%" },
	] as const)(
		"places the percent sign in $locale",
		async ({ locale, expected }) => {
			await activateLocale(locale);
			expect(formatFloat({ value: 21, decimals: 2, unit: "percent" })).toBe(
				expected,
			);
		},
	);

	it.each([
		{ locale: "en", expected: "€1,234.50" },
		{ locale: "fr", expected: "1\u202F234,50\u00A0€" },
	] as const)(
		"places the euro sign in $locale",
		async ({ locale, expected }) => {
			await activateLocale(locale);
			expect(formatFloat({ value: 1234.5, decimals: 2, unit: "euro" })).toBe(
				expected,
			);
		},
	);

	it.each([
		{ locale: "en", expected: "21.5%" },
		{ locale: "fr", expected: "21,5\u00A0%" },
	] as const)(
		"keeps the fraction digits of a number with a unit in $locale",
		async ({ locale, expected }) => {
			await activateLocale(locale);
			expect(formatNumber(21.5, "percent")).toBe(expected);
		},
	);

	it("gives the symbol of a unit for an input suffix", () => {
		expect(unitSymbol("euro")).toBe("€");
		expect(unitSymbol("kilometer")).toBe("km");
	});
});

describe("formatBool", () => {
	it("renders ✓ for true and − for false", () => {
		expect(formatBool(true)).toBe("✓");
		expect(formatBool(false)).toBe("−");
	});
});

describe("formatCompactNumber", () => {
	it("passes small values through (still readable as a count)", () => {
		expect(formatCompactNumber({ value: 0 })).toBe("0");
		expect(formatCompactNumber({ value: 42 })).toBe("42");
		expect(formatCompactNumber({ value: 999 })).toBe("999");
	});

	it("compacts thousands with the locale's k-equivalent suffix", () => {
		// `Intl.NumberFormat` is locale-driven, so we assert the shape
		// rather than a hard-coded "k" — k/К/万 all match here.
		const oneK = formatCompactNumber({ value: 1000 });
		expect(oneK).toMatch(/^1\.?0?[A-Za-zА-Яа-я万]+$/);
		const tenK = formatCompactNumber({ value: 10000 });
		expect(tenK).toMatch(/^10[A-Za-zА-Яа-я万]+$/);
	});

	it("compacts millions and beyond", () => {
		const oneM = formatCompactNumber({ value: 1_000_000 });
		expect(oneM).toMatch(/^1\.?0?[A-Za-zА-Яа-я万]+$/);
	});

	it("respects significant-digit precision", () => {
		// 1234 with 3 sig digits → ~"1.23k"; with 2 → ~"1.2k". The exact
		// suffix is locale-dependent, but the digit count is not.
		const three = formatCompactNumber({
			value: 1234,
			maximumSignificantDigits: 3,
		});
		const two = formatCompactNumber({
			value: 1234,
			maximumSignificantDigits: 2,
		});
		expect(three.length).toBeGreaterThan(two.length);
	});
});
