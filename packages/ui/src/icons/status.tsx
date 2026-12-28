import type { SVGProps } from "react";
import { cn } from "../lib/utils";

/**
 * Status icons in the Phosphor visual language.
 *
 *   • Duotone (tint + outline + accent) — `Queued`, `Running`,
 *     `AnyStatus`. Reads as "in flight" / "no specific state".
 *     `RunningStatusIcon` accepts an optional `progress` prop (0..1);
 *     without one it spins as an indeterminate loader.
 *
 *   • Fill (solid disk + negative-space symbol) — `Done`, `Failed`.
 *     Reads as "terminal".
 *
 * Each icon bakes in its canonical semantic color (`text-muted-foreground`,
 * `text-destructive`, …) as a default className. Consumers just
 * `<DoneStatusIcon className="size-4" />` and get the right color —
 * no need to remember to pass `iconClassName`. Override is via
 * `className`: `<DoneStatusIcon className="text-foreground" />` resolves
 * to `text-foreground` because `tailwind-merge` collapses conflicting
 * `text-*` classes (last wins).
 *
 * NOT for icons used in multiple semantic contexts (filter triggers,
 * generic utility icons) — those should stay color-neutral and
 * inherit from their parent.
 *
 * One of the two non-Lucide exceptions (the brand logos in `./brands`
 * are the other). Its semantics need fill —
 * duotone tint + outline reads "in flight", solid disk reads
 * "terminal", and `RunningStatusIcon` computes a progress wedge that
 * cannot be a static stroke glyph. Every other glyph lives on the
 * Lucide contract (24×24 viewBox, 2px centered stroke, round
 * caps/joins): stock aliases in `./core`, in-house customs authored
 * via `createLucideIcon` in `./custom`. Don't add icons here unless
 * they carry fill-state semantics like these.
 */

const RING_DASHES = [
	"M104,35a95.51,95.51,0,0,1,48,0",
	"M35.49,102.3a95.54,95.54,0,0,1,24-41.56",
	"M59.49,195.27a95.54,95.54,0,0,1-24-41.58",
	"M152,221a95.51,95.51,0,0,1-48,0",
	"M220.51,153.7a95.54,95.54,0,0,1-24,41.56",
	"M196.51,60.73a95.54,95.54,0,0,1,24,41.58",
];

function DashedRing() {
	return RING_DASHES.map((d) => (
		<path
			key={d}
			d={d}
			fill="none"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth={16}
		/>
	));
}

export function QueuedStatusIcon({
	className,
	...props
}: SVGProps<SVGSVGElement>) {
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			width={24}
			height={24}
			viewBox="0 0 256 256"
			aria-hidden="true"
			className={cn("text-muted-foreground", className)}
			{...props}
		>
			<circle cx={128} cy={128} r={96} fill="currentColor" opacity={0.2} />
			<DashedRing />
		</svg>
	);
}

const RUN_CX = 128;
const RUN_CY = 128;
const RUN_R = 96;

/**
 * Pie wedge filled clockwise from 12 o'clock to angle 2π·p, on the
 * Phosphor 256×256 grid.
 *
 *   p ≤ 0  → null (no wedge — dim ring only)
 *   0 < p < 1 → wedge from center to top, arc to end point, back to center
 *   p ≥ 1  → full disk via two semicircle arcs (SVG can't draw 360° in one)
 *
 * Coordinates are rounded to 2 decimals so React doesn't see a fresh
 * `d` string for sub-pixel changes during animated progress.
 */
function buildWedgePath(p: number): string | null {
	if (p <= 0) return null;
	if (p >= 1) {
		return `M ${RUN_CX} ${RUN_CY - RUN_R} A ${RUN_R} ${RUN_R} 0 1 1 ${RUN_CX} ${RUN_CY + RUN_R} A ${RUN_R} ${RUN_R} 0 1 1 ${RUN_CX} ${RUN_CY - RUN_R} Z`;
	}
	const angle = 2 * Math.PI * p;
	const endX = (RUN_CX + RUN_R * Math.sin(angle)).toFixed(2);
	const endY = (RUN_CY - RUN_R * Math.cos(angle)).toFixed(2);
	const largeArc = p > 0.5 ? 1 : 0;
	return `M ${RUN_CX} ${RUN_CY} L ${RUN_CX} ${RUN_CY - RUN_R} A ${RUN_R} ${RUN_R} 0 ${largeArc} 1 ${endX} ${endY} Z`;
}

export interface RunningStatusIconProps extends SVGProps<SVGSVGElement> {
	/**
	 * Determinate progress in [0, 1]. Renders a Linear-style pie wedge
	 * filled clockwise from 12 o'clock — 0 shows just the dim ring, 1
	 * shows a fully filled disk. Values outside the range are clamped.
	 *
	 * Omit to render an indeterminate spinner (a 25% wedge that spins).
	 * The action-status chip and filter menu pass no `progress` (they
	 * don't have one) and pick up the spinner automatically; only
	 * surfaces that *know* an action's progress should pass a value.
	 */
	progress?: number;
}

export function RunningStatusIcon({
	progress,
	className,
	...props
}: RunningStatusIconProps) {
	const isIndeterminate = progress === undefined;
	const clamped = isIndeterminate ? 0.25 : Math.max(0, Math.min(1, progress));
	const wedge = buildWedgePath(clamped);

	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			width={24}
			height={24}
			viewBox="0 0 256 256"
			aria-hidden="true"
			className={cn(
				"text-foreground",
				isIndeterminate && "motion-safe:animate-spin",
				className,
			)}
			{...props}
		>
			<circle
				cx={RUN_CX}
				cy={RUN_CY}
				r={RUN_R}
				fill="currentColor"
				opacity={0.2}
			/>
			<circle
				cx={RUN_CX}
				cy={RUN_CY}
				r={RUN_R}
				fill="none"
				stroke="currentColor"
				strokeWidth={16}
			/>
			{wedge ? <path d={wedge} fill="currentColor" /> : null}
		</svg>
	);
}

export function DoneStatusIcon({
	className,
	...props
}: SVGProps<SVGSVGElement>) {
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			width={24}
			height={24}
			viewBox="0 0 256 256"
			aria-hidden="true"
			className={cn("text-muted-foreground", className)}
			{...props}
		>
			<path
				fill="currentColor"
				d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm45.66,85.66-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z"
			/>
		</svg>
	);
}

export function FailedStatusIcon({
	className,
	...props
}: SVGProps<SVGSVGElement>) {
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			width={24}
			height={24}
			viewBox="0 0 256 256"
			aria-hidden="true"
			className={cn("text-destructive", className)}
			{...props}
		>
			<path
				fill="currentColor"
				d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm37.66,130.34a8,8,0,0,1-11.32,11.32L128,139.31l-26.34,26.35a8,8,0,0,1-11.32-11.32L116.69,128,90.34,101.66a8,8,0,0,1,11.32-11.32L128,116.69l26.34-26.35a8,8,0,0,1,11.32,11.32L139.31,128Z"
			/>
		</svg>
	);
}

/**
 * "Any status" — empty dashed ring, no tinted disk. Matches the
 * Phosphor visual language of {@link QueuedStatusIcon} but stripped
 * of the duotone background, which makes it read as "no specific
 * status / any". Defaults to `text-muted-foreground` to signal
 * neutrality.
 */
export function AnyStatusIcon({
	className,
	...props
}: SVGProps<SVGSVGElement>) {
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			width={24}
			height={24}
			viewBox="0 0 256 256"
			aria-hidden="true"
			className={cn("text-muted-foreground", className)}
			{...props}
		>
			<DashedRing />
		</svg>
	);
}
