import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog";
import type * as React from "react";
import { BACKDROP_MOTION, MODAL_MOTION } from "../lib/motion";
import { headingVariants, textVariants } from "../lib/typography";
import { cn } from "../lib/utils";
import { Button, type ButtonVariants } from "./button";
import { OverlayOutline, SurfaceTitleElement } from "./heading";
import {
	OverlayLayerScope,
	OverlayOpenProvider,
	useModalLayer,
	useOverlayOpen,
} from "./overlay-layer";

function AlertDialog(props: AlertDialogPrimitive.Root.Props) {
	const state = useOverlayOpen(props);
	return (
		<OverlayOpenProvider open={state.open} closeOnBack={state.closeOnBack}>
			<AlertDialogPrimitive.Root {...props} {...state.rootProps} />
		</OverlayOpenProvider>
	);
}

function AlertDialogTrigger(props: AlertDialogPrimitive.Trigger.Props) {
	return (
		<AlertDialogPrimitive.Trigger data-slot="alert-dialog-trigger" {...props} />
	);
}

function AlertDialogPortal(props: AlertDialogPrimitive.Portal.Props) {
	return (
		<AlertDialogPrimitive.Portal data-slot="alert-dialog-portal" {...props} />
	);
}

function AlertDialogOverlay({
	className,
	...props
}: AlertDialogPrimitive.Backdrop.Props) {
	return (
		<AlertDialogPrimitive.Backdrop
			forceRender
			data-slot="alert-dialog-overlay"
			className={cn(
				BACKDROP_MOTION,
				"fixed inset-0 z-50 overlay-scrim",
				className,
			)}
			{...props}
		/>
	);
}

function AlertDialogContent({
	className,
	children,
	...props
}: AlertDialogPrimitive.Popup.Props) {
	const modal = useModalLayer("alert-dialog");
	return (
		<AlertDialogPortal>
			<AlertDialogOverlay {...modal.backdropProps} />
			<AlertDialogPrimitive.Viewport
				data-slot="alert-dialog-viewport"
				className="fixed inset-0 z-50 flex overflow-y-auto overscroll-contain p-4"
			>
				<AlertDialogPrimitive.Popup
					data-slot="alert-dialog-content"
					{...modal.popupProps}
					className={cn(
						MODAL_MOTION,
						"overlay-dim relative m-auto grid w-full gap-4 rounded-xl border bg-background p-6 shadow-float outline-hidden sm:max-w-lg",
						className,
					)}
					{...props}
				>
					<OverlayLayerScope layer={modal.layer}>
						<OverlayOutline>{children}</OverlayOutline>
					</OverlayLayerScope>
				</AlertDialogPrimitive.Popup>
			</AlertDialogPrimitive.Viewport>
		</AlertDialogPortal>
	);
}

function AlertDialogHeader({
	className,
	...props
}: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="alert-dialog-header"
			className={cn("flex flex-col gap-2 text-center sm:text-left", className)}
			{...props}
		/>
	);
}

function AlertDialogFooter({
	className,
	...props
}: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="alert-dialog-footer"
			className={cn(
				"flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
				className,
			)}
			{...props}
		/>
	);
}

function AlertDialogTitle({
	className,
	...props
}: AlertDialogPrimitive.Title.Props) {
	return (
		<AlertDialogPrimitive.Title
			render={<SurfaceTitleElement />}
			data-slot="alert-dialog-title"
			className={cn(headingVariants({ size: "section" }), className)}
			{...props}
		/>
	);
}

function AlertDialogDescription({
	className,
	...props
}: AlertDialogPrimitive.Description.Props) {
	return (
		<AlertDialogPrimitive.Description
			data-slot="alert-dialog-description"
			className={cn(textVariants({ tone: "muted" }), className)}
			{...props}
		/>
	);
}

function AlertDialogAction(props: React.ComponentProps<typeof Button>) {
	return <Button data-slot="alert-dialog-action" {...props} />;
}

function AlertDialogCancel({
	variant = "outline",
	size = "default",
	...props
}: AlertDialogPrimitive.Close.Props & ButtonVariants) {
	return (
		<AlertDialogPrimitive.Close
			data-slot="alert-dialog-cancel"
			render={<Button variant={variant} size={size} />}
			{...props}
		/>
	);
}

export {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogOverlay,
	AlertDialogPortal,
	AlertDialogTitle,
	AlertDialogTrigger,
};
