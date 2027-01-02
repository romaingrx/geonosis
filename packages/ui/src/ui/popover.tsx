import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import type * as React from "react";
import { useState } from "react";
import { POPUP_MOTION } from "../lib/motion";
import { headingVariants } from "../lib/typography";
import { cn } from "../lib/utils";
import { OverlayOutline, SurfaceTitleElement } from "./heading";
import { useIsInsideModalSurface } from "./modal-surface-context";
import {
	OverlayLayerProvider,
	OverlayOpenProvider,
	useOverlayOpen,
} from "./overlay-layer";

function Popover<Payload = unknown>({
	modal,
	...props
}: PopoverPrimitive.Root.Props<Payload>) {
	const insideModalSurface = useIsInsideModalSurface();
	// A popover that a hover opened is no layer, like a tooltip: the page
	// shortcuts keep running while the pointer rests on the trigger.
	const [openedByHover, setOpenedByHover] = useState(false);
	const state = useOverlayOpen<PopoverPrimitive.Root.ChangeEventDetails>({
		...props,
		onOpenChange: (next, details) => {
			props.onOpenChange?.(next, details);
			if (!details.isCanceled)
				setOpenedByHover(next && details.reason === "trigger-hover");
		},
	});
	return (
		<OverlayOpenProvider
			open={state.open && !openedByHover}
			closeOnBack={state.closeOnBack}
		>
			<PopoverPrimitive.Root<Payload>
				modal={modal ?? insideModalSurface}
				{...props}
				{...state.rootProps}
			/>
		</OverlayOpenProvider>
	);
}

function PopoverTrigger<Payload = unknown>(
	props: PopoverPrimitive.Trigger.Props<Payload>,
) {
	return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

function PopoverContent({
	className,
	side = "bottom",
	align = "center",
	sideOffset = 4,
	alignOffset = 0,
	anchor,
	keepMounted,
	children,
	...props
}: PopoverPrimitive.Popup.Props &
	Pick<
		PopoverPrimitive.Positioner.Props,
		"side" | "align" | "sideOffset" | "alignOffset" | "anchor"
	> &
	Pick<PopoverPrimitive.Portal.Props, "keepMounted">) {
	// The portal holds the modal backdrop of Base UI. Its z-50 puts the
	// backdrop over the scrim of a sheet below.
	return (
		<PopoverPrimitive.Portal
			keepMounted={keepMounted}
			className="relative z-50"
		>
			<PopoverPrimitive.Positioner
				className="isolate z-50"
				side={side}
				align={align}
				sideOffset={sideOffset}
				alignOffset={alignOffset}
				anchor={anchor}
			>
				<PopoverPrimitive.Popup
					data-slot="popover-content"
					className={cn(
						"z-50 w-72 rounded-xl border bg-popover p-4 text-popover-foreground shadow-float outline-hidden",
						POPUP_MOTION,
						className,
					)}
					{...props}
				>
					<OverlayLayerProvider kind="popover">
						<OverlayOutline>{children}</OverlayOutline>
					</OverlayLayerProvider>
				</PopoverPrimitive.Popup>
			</PopoverPrimitive.Positioner>
		</PopoverPrimitive.Portal>
	);
}

function PopoverHeader({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="popover-header"
			className={cn("flex flex-col gap-1 text-sm", className)}
			{...props}
		/>
	);
}

function PopoverTitle({ className, ...props }: PopoverPrimitive.Title.Props) {
	return (
		<PopoverPrimitive.Title
			render={<SurfaceTitleElement />}
			data-slot="popover-title"
			className={cn(headingVariants({ size: "group" }), className)}
			{...props}
		/>
	);
}

function PopoverDescription({
	className,
	...props
}: PopoverPrimitive.Description.Props) {
	return (
		<PopoverPrimitive.Description
			data-slot="popover-description"
			className={cn("text-muted-foreground", className)}
			{...props}
		/>
	);
}

export {
	Popover,
	PopoverTrigger,
	PopoverContent,
	PopoverHeader,
	PopoverTitle,
	PopoverDescription,
};
