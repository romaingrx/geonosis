import { t } from "@lingui/core/macro";
import type { ComponentProps } from "react";
import { useState } from "react";
import { useInterval } from "../hooks/use-interval";
import {
	type BrailleAnimation,
	type BrailleAnimationName,
	brailleAnimations,
} from "../lib/braille-animations";
import { cn } from "../lib/utils";

export interface SpinnerProps extends Omit<
	ComponentProps<"output">,
	"children"
> {
	/**
	 * The braille animation to display. Pass a name (`"wave"`, `"braille"`,
	 * `"scan"`, `"pulse"`) or a `BrailleAnimation` object for custom
	 * animations.
	 *
	 * @default "wave"
	 */
	animation?: BrailleAnimationName | BrailleAnimation;
	/**
	 * Override the frame interval in milliseconds.
	 * Defaults to the animation's own recommended interval.
	 */
	interval?: number;
}

function resolveAnimation(
	input: BrailleAnimationName | BrailleAnimation | undefined,
): BrailleAnimation {
	if (input === undefined) return brailleAnimations.wave;
	if (typeof input === "string") return brailleAnimations[input];
	return input;
}

/**
 * Unicode braille loading spinner.
 *
 * Defaults to the `wave` animation (two sinusoidal strands, 4 chars wide).
 * Swap the animation without touching this component:
 *
 * ```tsx
 * <Spinner animation="pulse" />
 * <Spinner animation="braille" />
 * ```
 */
export function Spinner({
	animation: animationProp,
	interval,
	className,
	"aria-label": ariaLabel = t`Loading`,
	...props
}: SpinnerProps & { "aria-label"?: string }) {
	const animation = resolveAnimation(animationProp);
	const frameInterval = interval ?? animation.interval;
	const [frame, setFrame] = useState(0);
	useInterval(
		() => setFrame((f) => (f + 1) % animation.frames.length),
		frameInterval,
	);

	return (
		<output
			data-slot="spinner"
			aria-label={ariaLabel}
			className={cn(
				"inline-block font-mono leading-none text-current select-none",
				className,
			)}
			{...props}
		>
			{animation.frames[frame]}
		</output>
	);
}
