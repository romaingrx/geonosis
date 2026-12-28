import { resolveInitialLocale } from "@geonosis/i18n/detect";
import { afterEach, describe, expect, it, vi } from "vitest";

function stubNavigatorLanguages(languages: readonly string[]): void {
	vi.spyOn(window.navigator, "languages", "get").mockReturnValue(languages);
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("resolveInitialLocale", () => {
	it("prefers the stored locale over the browser languages", () => {
		stubNavigatorLanguages(["en-US", "en"]);
		expect(resolveInitialLocale("fr")).toBe("fr");
	});

	it("falls back to the first supported browser language", () => {
		stubNavigatorLanguages(["de-DE", "fr-CH", "en-US"]);
		expect(resolveInitialLocale(null)).toBe("fr");
	});

	it("matches base languages case-insensitively", () => {
		stubNavigatorLanguages(["FR-ca"]);
		expect(resolveInitialLocale(null)).toBe("fr");
	});

	it("falls back to en when no browser language is supported", () => {
		stubNavigatorLanguages(["de-DE", "ja"]);
		expect(resolveInitialLocale(null)).toBe("en");
	});

	it("falls back to en when the browser reports no languages", () => {
		stubNavigatorLanguages([]);
		expect(resolveInitialLocale(null)).toBe("en");
	});
});
