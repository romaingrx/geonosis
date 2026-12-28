import type { ComponentProps } from "react";
import { type DurationPrecision, formatDuration } from "../lib/duration";
import { cn } from "../lib/utils";
import { NoValue } from "./no-value";

/**
 * Render a duration in milliseconds as a tabular-numeric span. Pass
 * `null` for the "no value" affordance — falls through to `<NoValue />`
 * so callers don't special-case missing inputs.
 *
 * Use this everywhere a duration is computed and shown — meta rows,
 * table cells, KPI bodies. For the start/end-timestamp shape that's
 * common across action / job / run rows, prefer `<DurationBetween>`
 * which derives the ms internally.
 */
export interface DurationProps extends Omit<
	ComponentProps<"span">,
	"children"
> {
	/** Duration in milliseconds. `null` renders `<NoValue />`. */
	ms: number | null;
	/** The smallest unit shown. `"minute"` drops the seconds. */
	precision?: DurationPrecision;
}

export function Duration({ ms, precision, className, ...rest }: DurationProps) {
	if (ms === null) return <NoValue />;
	return (
		<span className={cn("tabular-nums", className)} {...rest}>
			{formatDuration(ms, precision)}
		</span>
	);
}

/**
 * Compute a duration from start + end ISO timestamps and render via
 * `<Duration>`. The common case for action / run / job rows where the
 * duration isn't precomputed by the server.
 *
 * Returns `<NoValue />` when either timestamp is missing (run hasn't
 * started or hasn't completed) or the resulting duration is invalid
 * (clock skew, malformed input). The progress strip handles the
 * in-flight story; this primitive is for terminal durations.
 */
export interface DurationBetweenProps extends Omit<
	ComponentProps<"span">,
	"children"
> {
	startedAt: string | null | undefined;
	completedAt: string | null | undefined;
}

export function DurationBetween({
	startedAt,
	completedAt,
	...rest
}: DurationBetweenProps) {
	if (!startedAt || !completedAt) return <NoValue />;
	const ms = new Date(completedAt).getTime() - new Date(startedAt).getTime();
	if (!Number.isFinite(ms) || ms < 0) return <NoValue />;
	return <Duration ms={ms} {...rest} />;
}
