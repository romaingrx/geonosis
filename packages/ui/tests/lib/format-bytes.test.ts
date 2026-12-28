import { activateLocale } from "@geonosis/i18n/activate";
import { formatBytes } from "@geonosis/ui/lib/format-bytes";
import { afterEach, describe, expect, it } from "vitest";

describe("formatBytes", () => {
	afterEach(() => activateLocale("en"));

	it.each([
		{ locale: "en", expected: ["512 bytes", "488 kB", "1.5 MB", "2.5 GB"] },
		{
			locale: "fr",
			expected: ["512 octets", "488 ko", "1,5 Mo", "2,5 Go"],
		},
	] as const)("names the unit in $locale", async ({ locale, expected }) => {
		await activateLocale(locale);
		expect([
			formatBytes(512),
			formatBytes(488 * 1024),
			formatBytes(1_572_864),
			formatBytes(2.5 * 1024 ** 3),
		]).toEqual(expected);
	});
});
