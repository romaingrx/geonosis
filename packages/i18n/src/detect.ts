import { isLocale, type Locale } from "./index";

/**
 * Resolve the locale to activate at boot:
 *
 * 1. `stored` — the user's persisted preference, when set.
 * 2. `navigator.languages` — first entry whose base language matches a
 *    supported locale (`"fr-CH"` → `"fr"`).
 * 3. `"en"` — the source locale.
 *
 * Steps 2–3 are the only sanctioned fallbacks in this package: browser
 * language lists are user environment, not app data, so "nothing
 * matched" legitimately means "serve the source locale".
 */
export function resolveInitialLocale(stored: Locale | null): Locale {
	if (stored !== null) return stored;
	const candidates =
		typeof navigator === "undefined" ? [] : navigator.languages;
	for (const candidate of candidates) {
		const base = candidate.toLowerCase().split("-")[0];
		if (isLocale(base)) return base;
	}
	return "en";
}
