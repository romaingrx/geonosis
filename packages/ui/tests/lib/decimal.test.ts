// @vitest-environment node
import { activateLocale } from "@geonosis/i18n/activate";
import {
	fromWireDecimal,
	toWireDecimal,
	toWireWholeNumber,
} from "@geonosis/ui/lib/decimal";
import { describe, expect, it, onTestFinished } from "vitest";

describe("toWireDecimal", () => {
	it.each([
		["  ", null],
		["1234.5", "1234.5"],
		["0,5", "0.5"],
		[",5", ".5"],
		["12,", "12."],
		["10 000", "10000"],
		["10\u00A0000,50", "10000.50"],
		["1\u202F234\u202F567,89", "1234567.89"],
		["1.234,56", "1234.56"],
		["1,234.56", "1234.56"],
		["1.234.567", "1234567"],
		["-1.234,56", "-1234.56"],
		["1\u202F234,56\u00A0€", "1234.56"],
		["€ 1.234,56", "1234.56"],
		["1.234,56 EUR", "1234.56"],
		["21 %", "21"],
	])("reads %j as %j", (raw, wire) => {
		expect(toWireDecimal(raw)).toBe(wire);
	});

	it("reads one comma before three digits as the locale shows it", async () => {
		expect(toWireDecimal("1.234")).toBe("1.234");
		expect(toWireDecimal("1,234")).toBe("1234");
		expect(toWireDecimal("-12,345")).toBe("-12345");
		expect(toWireDecimal("0,234")).toBe("0.234");
		expect(toWireDecimal("1,23")).toBe("1.23");

		await activateLocale("fr");
		onTestFinished(() => activateLocale("en"));

		expect(toWireDecimal("1,234")).toBe("1.234");
	});

	it.each(["10 00", "1.23.456", "1.234.56", "1,5 000", "12abc", "€", "%"])(
		"does not make a number of %j",
		(raw) => {
			expect(toWireDecimal(raw)).not.toMatch(/^-?\d*\.?\d*$/u);
		},
	);
});

describe("fromWireDecimal", () => {
	it("writes the decimal separator of the locale, which reads back", async () => {
		expect(fromWireDecimal("1060.50")).toBe("1060.50");

		await activateLocale("fr");
		onTestFinished(() => activateLocale("en"));

		expect(fromWireDecimal("1060.50")).toBe("1060,50");
		expect(toWireDecimal("1060,50")).toBe("1060.50");
	});
});

describe("toWireWholeNumber", () => {
	it.each([
		["", null],
		["125000", "125000"],
		["125 000", "125000"],
		["125.000", "125000"],
		["1,250,000", "1250000"],
		["12.5", "12.5"],
		["0.125", "0.125"],
	])("reads %j as %j", (raw, wire) => {
		expect(toWireWholeNumber(raw)).toBe(wire);
	});
});
