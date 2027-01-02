"use client";

import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import type * as React from "react";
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

/**
 * A swipe down closes it, the direction of the `DrawerContent` bottom
 * sheet. A side drawer sets `swipeDirection` and styles its own popup.
 */
function Drawer<Payload = unknown>(props: DrawerPrimitive.Root.Props<Payload>) {
	const state = useOverlayOpen(props);
	return (
		<OverlayOpenProvider open={state.open} closeOnBack={state.closeOnBack}>
			<DrawerPrimitive.Root<Payload> {...props} {...state.rootProps} />
		</OverlayOpenProvider>
	);
}

const DrawerTrigger = DrawerPrimitive.Trigger;

const DrawerPortal = DrawerPrimitive.Portal;

const DrawerClose = DrawerPrimitive.Close;

function DrawerOverlay({
	className,
	...props
}: DrawerPrimitive.Backdrop.Props) {
	return (
		<DrawerPrimitive.Backdrop
			forceRender
			data-slot="drawer-overlay"
			className={cn(
				"fixed inset-0 z-50 min-h-dvh overlay-scrim opacity-[calc(1-var(--drawer-swipe-progress))] transition-opacity duration-240 ease-out data-ending-style:opacity-0 data-ending-style:duration-160 data-starting-style:opacity-0 data-swiping:duration-0 supports-[-webkit-touch-callout:none]:absolute",
				className,
			)}
			{...props}
		/>
	);
}

function DrawerSwipeHandle({
	className,
	...props
}: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="drawer-swipe-handle"
			aria-hidden="true"
			className={cn(
				"flex shrink-0 cursor-grab justify-center pt-2 pb-4 after:block after:h-1 after:w-10 after:rounded-full after:bg-border active:cursor-grabbing",
				className,
			)}
			{...props}
		/>
	);
}

/**
 * A bottom sheet. Its children are the parts of the frame: a header and
 * a footer that stay on screen, around one `DrawerBody` that scrolls.
 */
function DrawerContent({
	className,
	children,
	...props
}: DrawerPrimitive.Popup.Props) {
	const modal = useModalLayer("drawer");
	return (
		<DrawerPortal>
			<DrawerOverlay {...modal.backdropProps} />
			<DrawerPrimitive.Viewport
				data-slot="drawer-viewport"
				className="fixed inset-0 z-50"
			>
				<DrawerPrimitive.Popup
					data-slot="drawer-content"
					{...modal.popupProps}
					className={cn(
						"overlay-dim fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] transform-[translateY(var(--drawer-swipe-movement-y))] flex-col rounded-t-xl border-t surface-floating pb-[env(safe-area-inset-bottom)] outline-hidden transition-transform duration-240 ease-out data-ending-style:transform-[translateY(calc(100%+2px))] data-ending-style:duration-160 data-starting-style:transform-[translateY(calc(100%+2px))] data-swiping:duration-0 data-swiping:select-none",
						className,
					)}
					{...props}
				>
					<OverlayLayerScope layer={modal.layer}>
						<ModalSurfaceProvider>
							<OverlayOutline>{children}</OverlayOutline>
						</ModalSurfaceProvider>
					</OverlayLayerScope>
				</DrawerPrimitive.Popup>
			</DrawerPrimitive.Viewport>
		</DrawerPortal>
	);
}

/** `DrawerVirtualKeyboardProvider` scrolls it to keep the focused field above the keyboard. */
function DrawerBody({ className, ...props }: DrawerPrimitive.Content.Props) {
	return (
		<DrawerPrimitive.Content
			data-slot="drawer-body"
			className={cn(
				"min-h-0 flex-1 overflow-y-auto overscroll-contain px-4",
				className,
			)}
			{...props}
		/>
	);
}

const DrawerVirtualKeyboardProvider = DrawerPrimitive.VirtualKeyboardProvider;

function DrawerHeader({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="drawer-header"
			className={cn("flex flex-col gap-1.5 p-4 pb-0", className)}
			{...props}
		/>
	);
}

function DrawerFooter({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="drawer-footer"
			className={cn("mt-auto flex flex-col gap-2 p-4", className)}
			{...props}
		/>
	);
}

function DrawerTitle({ className, ...props }: DrawerPrimitive.Title.Props) {
	return (
		<DrawerPrimitive.Title
			render={<SurfaceTitleElement />}
			data-slot="drawer-title"
			className={cn(
				headingVariants({ size: "section" }),
				"text-foreground",
				className,
			)}
			{...props}
		/>
	);
}

function DrawerDescription({
	className,
	...props
}: DrawerPrimitive.Description.Props) {
	return (
		<DrawerPrimitive.Description
			data-slot="drawer-description"
			className={cn(textVariants({ tone: "muted" }), className)}
			{...props}
		/>
	);
}

export {
	Drawer,
	DrawerPortal,
	DrawerOverlay,
	DrawerSwipeHandle,
	DrawerTrigger,
	DrawerClose,
	DrawerContent,
	DrawerBody,
	DrawerVirtualKeyboardProvider,
	DrawerHeader,
	DrawerFooter,
	DrawerTitle,
	DrawerDescription,
};
