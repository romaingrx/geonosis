declare const timeZoneBrand: unique symbol;

export type TimeZone = string & { readonly [timeZoneBrand]: true };

const FALLBACK_TIME_ZONES = [
	"UTC",
	"America/Los_Angeles",
	"America/Denver",
	"America/Chicago",
	"America/New_York",
	"America/Sao_Paulo",
	"Europe/London",
	"Europe/Paris",
	"Europe/Zurich",
	"Europe/Berlin",
	"Asia/Dubai",
	"Asia/Kolkata",
	"Asia/Singapore",
	"Asia/Tokyo",
	"Australia/Sydney",
] as const;

// An older browser has no `supportedValuesOf`, and the TypeScript lib types omit that case.
interface IntlWithSupportedValues {
	supportedValuesOf?: (key: "timeZone") => string[];
}

function isValidTimeZone(timeZone: string): timeZone is TimeZone {
	try {
		new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
		return true;
	} catch {
		return false;
	}
}

export function parseTimeZone(value: unknown): TimeZone | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	if (!trimmed) return null;
	return isValidTimeZone(trimmed) ? trimmed : null;
}

export function getBrowserTimeZone(): TimeZone | undefined {
	try {
		const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		if (!timeZone || !isValidTimeZone(timeZone)) return undefined;
		return timeZone;
	} catch {
		return undefined;
	}
}

export function resolveTimeZone(timeZone: unknown): TimeZone | undefined {
	if (timeZone === null || timeZone === undefined) return getBrowserTimeZone();
	return parseTimeZone(timeZone) ?? getBrowserTimeZone();
}

export function getSupportedTimeZones(): readonly TimeZone[] {
	const intl: IntlWithSupportedValues = Intl;
	// `supportedValuesOf` (and the static fallback) return canonical IANA
	// names, and `getBrowserTimeZone` is already validated — so candidates are
	// trusted directly rather than re-parsed through `Intl.DateTimeFormat` once
	// per zone (~hundreds of formatter constructions) on every import.
	const supported = intl.supportedValuesOf?.("timeZone") ?? FALLBACK_TIME_ZONES;
	const browser = getBrowserTimeZone();
	const seen = new Set<string>();
	const out: TimeZone[] = [];
	for (const candidate of [browser, "UTC", ...supported]) {
		if (!candidate || seen.has(candidate)) continue;
		seen.add(candidate);
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- each candidate is a canonical name or is already valid, and a check of each one is slow.
		out.push(candidate as TimeZone);
	}
	return out;
}
