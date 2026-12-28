import { i18n } from "@lingui/core";

export const SUPPORTED_LOCALES = ["en", "fr"] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export function isLocale(value: unknown): value is Locale {
	return SUPPORTED_LOCALES.some((locale) => locale === value);
}

/**
 * Narrow persisted / external input to a supported locale. Returns
 * `null` (= auto / browser detection) for anything unknown — the only
 * sanctioned fallback in this package; see `resolveInitialLocale`.
 */
export function parseLocale(value: unknown): Locale | null {
	return isLocale(value) ? value : null;
}

/**
 * The app-wide Lingui instance. This is the `@lingui/core` global that
 * the `t` / `plural` / `msg` macros bind to, re-exported so consumers
 * have exactly one import path for reading `i18n.locale` or resolving
 * `MessageDescriptor`s via `i18n._(...)`.
 */
export { i18n };
