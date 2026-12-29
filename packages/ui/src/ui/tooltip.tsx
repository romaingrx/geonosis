"use client";

import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import { POPUP_MOTION } from "../lib/motion";
import { cn } from "../lib/utils";

/**
 * The first tooltip waits for the delay of its trigger, so a pointer that
 * passes over a trigger opens nothing. Base UI then opens an adjacent
 * tooltip at once, with no animation (`data-instant`).
 */
const TooltipProvider = TooltipPrimitive.Provider;

/**
 * The wait of a trigger before its tooltip opens. `default` leaves the
 * delay to the provider (600 ms in Base UI). `quick` is for a control that
 * shows only an icon and that a user reads many times a day, such as a row
 * of the collapsed sidebar: its tooltip is its only label.
 */
type TooltipDelay = "default" | "quick";

const QUICK_TOOLTIP_DELAY_MS = 300;

function Tooltip(props: TooltipPrimitive.Root.Props) {
	return <TooltipPrimitive.Root {...props} />;
}

function TooltipTrigger({
	delay = "default",
	...props
}: Omit<TooltipPrimitive.Trigger.Props, "delay"> & { delay?: TooltipDelay }) {
	return (
		<TooltipPrimitive.Trigger
			data-slot="tooltip-trigger"
			delay={delay === "quick" ? QUICK_TOOLTIP_DELAY_MS : undefined}
			{...props}
		/>
	);
}

/**
 * Floating label/description bound to a trigger. Uses the same surface
 * tokens (`bg-popover`, `text-popover-foreground`, `border`,
 * `shadow-float`) as the other floating primitives, so floating chrome shares
 * one visual vocabulary across the app.
 *
 * No arrow — the canonical Linear / Vercel / GitHub / Notion choice.
 * On a bordered popover surface, an SVG arrow has no border-stroke and
 * its seam with the body exposes the body's border line where the
 * arrow's slanted edges meet it. Stacking a stroked + filled arrow to
 * fix that is over-engineering; the slide-in animation + 4px
 * `sideOffset` already communicate the trigger relationship clearly.
 */
function TooltipContent({
	className,
	side = "top",
	align = "center",
	sideOffset = 4,
	alignOffset = 0,
	children,
	...props
}: TooltipPrimitive.Popup.Props &
	Pick<
		TooltipPrimitive.Positioner.Props,
		"side" | "align" | "sideOffset" | "alignOffset"
	>) {
	return (
		<TooltipPrimitive.Portal>
			<TooltipPrimitive.Positioner
				className="isolate z-50"
				side={side}
				align={align}
				sideOffset={sideOffset}
				alignOffset={alignOffset}
			>
				<TooltipPrimitive.Popup
					data-slot="tooltip-content"
					className={cn(
						POPUP_MOTION,
						"z-50 w-fit rounded-md border bg-popover px-2.5 py-1.5 text-xs text-balance text-popover-foreground shadow-float data-instant:transition-none data-instant:duration-0 data-instant:data-ending-style:duration-0",
						className,
					)}
					{...props}
				>
					{children}
				</TooltipPrimitive.Popup>
			</TooltipPrimitive.Positioner>
		</TooltipPrimitive.Portal>
	);
}

export {
	Tooltip,
	TooltipContent,
	type TooltipDelay,
	TooltipProvider,
	TooltipTrigger,
};
