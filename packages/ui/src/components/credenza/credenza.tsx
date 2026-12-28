import type { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import {
	type ComponentProps,
	createContext,
	type ReactNode,
	useContext,
} from "react";
import { useIsMobile } from "../../hooks/use-mobile";
import { cn } from "../../lib/utils";
import {
	Dialog,
	DialogClose,
	DialogCloseButton,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "../../ui/dialog";
import {
	Drawer,
	DrawerBody,
	DrawerContent,
	DrawerSwipeHandle,
	DrawerVirtualKeyboardProvider,
} from "../../ui/drawer";

const MobileContext = createContext<boolean | null>(null);

export type CredenzaChangeEventDetails =
	| DialogPrimitive.Root.ChangeEventDetails
	| DrawerPrimitive.Root.ChangeEventDetails;

export interface CredenzaProps {
	open: boolean;
	onOpenChange: (
		open: boolean,
		eventDetails: CredenzaChangeEventDetails,
	) => void;
	children?: ReactNode;
}

/**
 * A dialog for a short task. Below 768 px it is a bottom
 * sheet that a swipe down closes, with its main button at the bottom.
 * On a phone, the header and the footer stay on screen while
 * `CredenzaBody` scrolls.
 */
export function Credenza({ children, ...props }: CredenzaProps) {
	const mobile = useIsMobile();
	return (
		<MobileContext.Provider value={mobile}>
			{mobile ? (
				<Drawer {...props}>
					<DrawerVirtualKeyboardProvider>
						{children}
					</DrawerVirtualKeyboardProvider>
				</Drawer>
			) : (
				<Dialog {...props}>{children}</Dialog>
			)}
		</MobileContext.Provider>
	);
}

function useCredenzaMobile(): boolean {
	const mobile = useContext(MobileContext);
	if (mobile === null) {
		throw new Error("Credenza sub-components must be used inside <Credenza>");
	}
	return mobile;
}

export const CredenzaClose = DialogClose;

export function CredenzaContent({
	children,
	className,
	...props
}: ComponentProps<"div">) {
	if (useCredenzaMobile()) {
		return (
			<DrawerContent
				data-slot="credenza-content"
				className={cn(
					"gap-4 pb-[calc(1rem+env(safe-area-inset-bottom))]",
					className,
					"max-w-none!",
				)}
				{...props}
			>
				<DrawerSwipeHandle className="pb-0" />
				{children}
				{/* A screen reader or a keyboard on a phone needs a way out. */}
				<DialogCloseButton className="not-focus-visible:sr-only" />
			</DrawerContent>
		);
	}
	return (
		<DialogContent
			data-slot="credenza-content"
			className={className}
			{...props}
		>
			{children}
		</DialogContent>
	);
}

export function CredenzaHeader({ className, ...props }: ComponentProps<"div">) {
	const mobile = useCredenzaMobile();
	return (
		<div
			data-slot="credenza-header"
			className={cn("flex flex-col gap-2", mobile && "px-4", className)}
			{...props}
		/>
	);
}

export const CredenzaTitle = DialogTitle;
export const CredenzaDescription = DialogDescription;

/** A button in `CredenzaFooter` submits a form in the body with `form={id}`. */
export function CredenzaBody(props: ComponentProps<"div">) {
	const Body = useCredenzaMobile() ? DrawerBody : "div";
	return <Body data-slot="credenza-body" {...props} />;
}

export function CredenzaFooter({ className, ...props }: ComponentProps<"div">) {
	const mobile = useCredenzaMobile();
	return (
		<div
			data-slot="credenza-footer"
			className={cn(
				mobile ? "flex flex-col gap-2 px-4" : "flex flex-row justify-end gap-2",
				className,
			)}
			{...props}
		/>
	);
}
