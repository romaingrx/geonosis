import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { t } from "@lingui/core/macro";
import { XIcon } from "lucide-react";
import type * as React from "react";
import { BACKDROP_MOTION } from "../lib/motion";
import { headingVariants, textVariants } from "../lib/typography";
import { cn } from "../lib/utils";
import { OverlayOutline, SurfaceTitleElement } from "./heading";
import { ModalSurfaceProvider } from "./modal-surface-context";
import {
	OverlayLayerScope,
	OverlayOpenProvider,
	useModalLayer,
	useOverlayOpen,
} from "./overlay-layer";

function Sheet(props: SheetPrimitive.Root.Props) {
	const state = useOverlayOpen(props);
	return (
		<OverlayOpenProvider open={state.open} closeOnBack={state.closeOnBack}>
			<SheetPrimitive.Root {...props} {...state.rootProps} />
		</OverlayOpenProvider>
	);
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
	return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
	return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
	return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
	return (
		<SheetPrimitive.Backdrop
			forceRender
			data-slot="sheet-overlay"
			className={cn(
				BACKDROP_MOTION,
				"fixed inset-0 z-50 overlay-scrim",
				className,
			)}
			{...props}
		/>
	);
}

const DOCUMENT_KEYS = new Set(["ArrowUp", "ArrowDown", "Home", "End"]);

// A sheet under another sheet shrinks, so it shows behind the sheet above
// it. From `sm`, it also moves away from its edge: a floating phone sheet
// fills the width, so the move would push it off the screen.
const COVERED_SHIFT_CLASS = {
	right: "sm:covered-by-sheet:-translate-x-6",
	left: "sm:covered-by-sheet:translate-x-6",
	top: "sm:covered-by-sheet:translate-y-6",
	bottom: "sm:covered-by-sheet:-translate-y-6",
} as const;

function SheetContent({
	className,
	children,
	side = "right",
	variant = "edge",
	showCloseButton = true,
	onKeyDown,
	...props
}: SheetPrimitive.Popup.Props & {
	side?: "top" | "right" | "bottom" | "left";
	/**
	 * `edge` (default) — flush against the viewport edge, full-height,
	 * with a hairline border on the interior side.
	 *
	 * `floating` — Linear-style card: offset from the viewport edges,
	 * rounded corners, a soft shadow, no border. Only available for
	 * left/right sides (top/bottom fall back to `edge`).
	 */
	variant?: "edge" | "floating";
	showCloseButton?: boolean;
}) {
	const isHorizontal = side === "left" || side === "right";
	const effectiveVariant = isHorizontal ? variant : "edge";
	const modal = useModalLayer("sheet");
	return (
		<SheetPortal>
			<SheetOverlay {...modal.backdropProps} />
			<SheetPrimitive.Popup
				data-slot="sheet-content"
				data-variant={effectiveVariant}
				{...modal.popupProps}
				// Base UI unmounts the popup after all its transitions end. The
				// popup transitions only `translate` and `scale`: a transition on
				// another property, such as the outline when the focus leaves at
				// close, would show the popup again after the slide-out.
				className={cn(
					"overlay-dim fixed z-50 flex flex-col gap-4 bg-background outline-hidden transition-[translate,scale] duration-240 ease-out data-ending-style:duration-160 covered-by-sheet:scale-96",
					COVERED_SHIFT_CLASS[side],
					effectiveVariant === "edge" && "shadow-float",
					effectiveVariant === "floating" &&
						"rounded-xl shadow-float ring-1 ring-border/60",
					side === "right" &&
						effectiveVariant === "edge" &&
						"inset-y-0 right-0 h-full w-3/4 border-l data-ending-style:translate-x-full data-starting-style:translate-x-full sm:max-w-sm",
					side === "right" &&
						effectiveVariant === "floating" &&
						"inset-y-2 right-2 h-[calc(100vh-1rem)] w-[calc(100vw-1rem)] data-ending-style:translate-x-[calc(100%+(--spacing(2)))] data-starting-style:translate-x-[calc(100%+(--spacing(2)))] sm:max-w-sm",
					side === "left" &&
						effectiveVariant === "edge" &&
						"inset-y-0 left-0 h-full w-3/4 border-r data-ending-style:-translate-x-full data-starting-style:-translate-x-full sm:max-w-sm",
					side === "left" &&
						effectiveVariant === "floating" &&
						"inset-y-2 left-2 h-[calc(100vh-1rem)] w-[calc(100vw-1rem)] data-ending-style:-translate-x-[calc(100%+(--spacing(2)))] data-starting-style:-translate-x-[calc(100%+(--spacing(2)))] sm:max-w-sm",
					side === "top" &&
						"inset-x-0 top-0 h-auto border-b shadow-float data-ending-style:-translate-y-full data-starting-style:-translate-y-full",
					side === "bottom" &&
						"inset-x-0 bottom-0 h-auto border-t shadow-float data-ending-style:translate-y-full data-starting-style:translate-y-full",
					className,
				)}
				onKeyDown={(event) => {
					onKeyDown?.(event);
					// Base UI stops these keys at the popup. The peek row
					// shortcuts listen on the document.
					if (DOCUMENT_KEYS.has(event.key)) event.preventBaseUIHandler();
				}}
				{...props}
			>
				<OverlayLayerScope layer={modal.layer}>
					<ModalSurfaceProvider>
						<OverlayOutline>{children}</OverlayOutline>
					</ModalSurfaceProvider>
				</OverlayLayerScope>
				{showCloseButton && (
					<SheetPrimitive.Close className="absolute top-4 right-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none">
						<XIcon className="size-4" />
						<span className="sr-only">{t`Close`}</span>
					</SheetPrimitive.Close>
				)}
			</SheetPrimitive.Popup>
		</SheetPortal>
	);
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sheet-header"
			className={cn("flex flex-col gap-1.5 p-4", className)}
			{...props}
		/>
	);
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sheet-footer"
			className={cn("mt-auto flex flex-col gap-2 p-4", className)}
			{...props}
		/>
	);
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
	return (
		<SheetPrimitive.Title
			render={<SurfaceTitleElement />}
			data-slot="sheet-title"
			className={cn(
				headingVariants({ size: "section" }),
				"text-foreground",
				className,
			)}
			{...props}
		/>
	);
}

function SheetDescription({
	className,
	...props
}: SheetPrimitive.Description.Props) {
	return (
		<SheetPrimitive.Description
			data-slot="sheet-description"
			className={cn(textVariants({ tone: "muted" }), className)}
			{...props}
		/>
	);
}

export {
	Sheet,
	SheetTrigger,
	SheetClose,
	SheetContent,
	SheetHeader,
	SheetFooter,
	SheetTitle,
	SheetDescription,
};
