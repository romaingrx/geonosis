export const DAY_MS = 86_400_000;

/** The whole days from the ISO instant `since` to `now`. */
export function wholeDaysSince(since: string, now: Date): number {
	return Math.floor((now.getTime() - new Date(since).getTime()) / DAY_MS);
}

/** The smallest unit that a formatted duration shows. */
export type DurationPrecision = "second" | "minute";

const UNIT = {
	second: { ms: 1000, suffix: "s" },
	minute: { ms: 60_000, suffix: "m" },
} as const satisfies Record<DurationPrecision, unknown>;

/**
 * Format a duration in milliseconds for human display.
 *
 * Output shape, at the default `"second"` precision:
 * - `0` / negative / NaN → `"0s"` (defensive — true zero is unusual)
 * - `0 < ms < 1000`      → `"<1s"` (sub-second positive — "happened, very fast")
 * - `< 60s`              → `"45s"`
 * - `< 60m`              → `"3m 12s"` (seconds zero-padded)
 * - `>= 1h`              → `"2h 14m"` (minutes zero-padded; seconds dropped)
 *
 * The `"minute"` precision is for values that are whole minutes, such as
 * the time sheet of an issue: `"0m"`, `"<1m"`, `"45m"`, `"2h 14m"`.
 *
 * `"<1s"` matches the convention in Datadog, Sentry, Vercel logs, and
 * GitHub Actions — `"0s"` reads as "didn't happen / wasn't measured",
 * `"<1s"` reads as "happened, just very fast". Callers that need a
 * "no value" affordance for missing endpoints should reach for
 * `<NoValue />` themselves rather than special-casing the formatter.
 *
 * @example
 *   formatDuration(0)                   // "0s"
 *   formatDuration(500)                 // "<1s"
 *   formatDuration(45_000)              // "45s"
 *   formatDuration(192_500)             // "3m 12s"
 *   formatDuration(8_064_000)           // "2h 14m"
 *   formatDuration(2_700_000, "minute") // "45m"
 */
export function formatDuration(
	ms: number,
	precision: DurationPrecision = "second",
): string {
	const unit = UNIT[precision];
	if (!Number.isFinite(ms) || ms <= 0) return `0${unit.suffix}`;
	if (ms < unit.ms) return `<1${unit.suffix}`;
	const totalSeconds = Math.floor(ms / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
	if (precision === "minute") return `${minutes}m`;
	if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
	return `${seconds}s`;
}
