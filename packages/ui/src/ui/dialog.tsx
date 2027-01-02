import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { t } from "@lingui/core/macro";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";
import type * as React from "react";
import { BACKDROP_MOTION, MODAL_MOTION } from "../lib/motion";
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

function Dialog(props: DialogPrimitive.Root.Props) {
	const state = useOverlayOpen(props);
	return (
		<OverlayOpenProvider open={state.open} closeOnBack={state.closeOnBack}>
			<DialogPrimitive.Root {...props} {...state.rootProps} />
		</OverlayOpenProvider>
	);
}

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

function DialogOverlay({
	className,
	...props
}: DialogPrimitive.Backdrop.Props) {
	return (
		<DialogPrimitive.Backdrop
			forceRender
			data-slot="dialog-overlay"
			className={cn(
				BACKDROP_MOTION,
				"fixed inset-0 z-50 overlay-scrim",
				className,
			)}
			{...props}
		/>
	);
}

const dialogContentVariants = cva(
	"overlay-dim relative m-auto w-full rounded-xl border bg-background shadow-float outline-hidden",
	{
		variants: {
			size: {
				default: "grid gap-4 p-6 sm:max-w-lg",
				/** Almost as large as the page, and its parts scroll. */
				window: "flex h-full max-h-240 max-w-6xl flex-col overflow-hidden",
			},
		},
		defaultVariants: { size: "default" },
	},
);

function DialogContent({
	className,
	size,
	children,
	showCloseButton = true,
	instant = false,
	scrim = "default",
	...props
}: DialogPrimitive.Popup.Props &
	VariantProps<typeof dialogContentVariants> & {
		showCloseButton?: boolean;
		/** Open and close with no motion, for a dialog that a shortcut opens
		 *  many times a day. Reduced motion keeps a fade
		 *  through `transition-property`, so the duration is 0 too. */
		instant?: boolean;
		/** `subtle` keeps the page readable under a dialog that the person
		 *  opens to go somewhere else, such as the command palette. */
		scrim?: "default" | "subtle";
	}) {
	const modal = useModalLayer("dialog");
	return (
		<DialogPortal>
			<DialogOverlay
				{...modal.backdropProps}
				className={cn(
					instant && "transition-none duration-0 data-ending-style:duration-0",
					scrim === "subtle" && "[--scrim:var(--scrim-subtle)]",
				)}
			/>
			<DialogPrimitive.Viewport
				data-slot="dialog-viewport"
				className="fixed inset-0 z-50 flex overflow-y-auto overscroll-contain p-4"
			>
				<DialogPrimitive.Popup
					data-slot="dialog-content"
					{...modal.popupProps}
					className={cn(
						MODAL_MOTION,
						dialogContentVariants({ size }),
						instant &&
							"transition-none duration-0 data-ending-style:duration-0",
						className,
					)}
					{...props}
				>
					<OverlayLayerScope layer={modal.layer}>
						<ModalSurfaceProvider>
							<OverlayOutline>{children}</OverlayOutline>
						</ModalSurfaceProvider>
					</OverlayLayerScope>
					{showCloseButton && <DialogCloseButton />}
				</DialogPrimitive.Popup>
			</DialogPrimitive.Viewport>
		</DialogPortal>
	);
}

function DialogCloseButton({
	className,
	...props
}: DialogPrimitive.Close.Props) {
	return (
		<DialogPrimitive.Close
			data-slot="dialog-close"
			className={cn(
				"touch-hit-area absolute top-4 right-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
				className,
			)}
			{...props}
		>
			<X />
			<span className="sr-only">{t`Close`}</span>
		</DialogPrimitive.Close>
	);
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="dialog-header"
			className={cn("flex flex-col gap-2 text-center sm:text-left", className)}
			{...props}
		/>
	);
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="dialog-footer"
			className={cn(
				"flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
				className,
			)}
			{...props}
		/>
	);
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
	return (
		<DialogPrimitive.Title
			render={<SurfaceTitleElement />}
			data-slot="dialog-title"
			className={cn(headingVariants({ size: "section" }), className)}
			{...props}
		/>
	);
}

function DialogDescription({
	className,
	...props
}: DialogPrimitive.Description.Props) {
	return (
		<DialogPrimitive.Description
			data-slot="dialog-description"
			className={cn(textVariants({ tone: "muted" }), className)}
			{...props}
		/>
	);
}

export {
	Dialog,
	DialogPortal,
	DialogOverlay,
	DialogTrigger,
	DialogClose,
	DialogCloseButton,
	DialogContent,
	DialogHeader,
	DialogFooter,
	DialogTitle,
	DialogDescription,
};
