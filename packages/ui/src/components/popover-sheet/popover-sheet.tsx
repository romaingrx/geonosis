"use client";

import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import {
	createContext,
	type HTMLAttributes,
	type ReactElement,
	type ReactNode,
	type RefObject,
	useContext,
} from "react";
import { useIsMobile } from "../../hooks/use-mobile";
import {
	Drawer,
	DrawerBody,
	DrawerTrigger,
	DrawerVirtualKeyboardProvider,
} from "../../ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "../../ui/popover";
import { BottomSheetContent } from "../bottom-sheet";

/** Lets triggers outside a `PopoverSheet` open it, each with its own
 *  payload. */
export class PopoverSheetHandle<Payload> {
	readonly popover = PopoverPrimitive.createHandle<Payload>();
	readonly sheet = DrawerPrimitive.createHandle<Payload>();

	close(): void {
		this.popover.close();
		this.sheet.close();
	}
}

/** Whether the enclosing `PopoverSheet` renders a sheet. Its parts follow
 *  the root, not their own read of the viewport: a part that re-renders
 *  before the root would otherwise mount outside the root that it needs. */
const PopoverSheetMobileContext = createContext<boolean | null>(null);

function usePopoverSheetMobile(): boolean {
	const mobile = useContext(PopoverSheetMobileContext);
	if (mobile === null) {
		throw new Error("PopoverSheetContent must be inside <PopoverSheet>.");
	}
	return mobile;
}

type PopoverSheetChangeDetails =
	| PopoverPrimitive.Root.ChangeEventDetails
	| DrawerPrimitive.Root.ChangeEventDetails;

export interface PopoverSheetProps<Payload> {
	open?: boolean;
	onOpenChange?: (open: boolean, details: PopoverSheetChangeDetails) => void;
	/** The popover only. A sheet is always modal. */
	modal?: boolean;
	/** The children then render from the payload of the trigger. */
	handle?: PopoverSheetHandle<Payload>;
	children: ReactNode | ((args: { payload: Payload | undefined }) => ReactNode);
}

/**
 * A popover, or a bottom sheet on a phone. A `PopoverSheet` inside
 * another one opens a sheet on top of it, which a swipe or Back closes
 * first.
 */
export function PopoverSheet<Payload = unknown>({
	handle,
	...props
}: PopoverSheetProps<Payload>) {
	const mobile = useIsMobile();
	const { modal, ...sheetProps } = props;
	return (
		<PopoverSheetMobileContext.Provider value={mobile}>
			{mobile ? (
				<Drawer<Payload> handle={handle?.sheet} {...sheetProps} />
			) : (
				<Popover<Payload>
					handle={handle?.popover}
					modal={modal}
					{...sheetProps}
				/>
			)}
		</PopoverSheetMobileContext.Provider>
	);
}

export interface PopoverSheetTriggerProps<Payload> extends Omit<
	HTMLAttributes<HTMLElement>,
	"children"
> {
	render: ReactElement;
	children?: ReactNode;
	/** The handle of a `PopoverSheet` that this trigger opens from outside it. */
	handle?: PopoverSheetHandle<Payload>;
	payload?: Payload;
	/** Set to `false` when `render` is not a `<button>`. */
	nativeButton?: boolean;
	/** A phone has no hover. Its sheet opens on a press. */
	openOnHover?: boolean;
	delay?: number;
}

export function PopoverSheetTrigger<Payload = unknown>({
	handle,
	openOnHover,
	delay,
	...props
}: PopoverSheetTriggerProps<Payload>) {
	const rootMobile = useContext(PopoverSheetMobileContext);
	const viewportMobile = useIsMobile();
	const mobile = handle ? viewportMobile : rootMobile;
	if (mobile === null) {
		throw new Error(
			"PopoverSheetTrigger must be inside <PopoverSheet> or have its handle.",
		);
	}
	if (mobile) {
		return <DrawerTrigger<Payload> handle={handle?.sheet} {...props} />;
	}
	return (
		<PopoverTrigger<Payload>
			handle={handle?.popover}
			openOnHover={openOnHover}
			delay={delay}
			{...props}
		/>
	);
}

export interface PopoverSheetContentProps {
	/** The heading of the phone sheet, and the accessible name of the
	 *  popover. Without `visibleTitle`, the heading is for a screen reader
	 *  only. */
	title: string;
	visibleTitle?: boolean;
	side?: "top" | "bottom" | "left" | "right";
	align?: "start" | "center" | "end";
	sideOffset?: number;
	/** What the popover stands beside, if it is not the trigger. The phone
	 *  sheet ignores it. */
	anchor?: () => Element | null;
	/** Styles the popover. The phone sheet ignores it, and the placement. */
	className?: string;
	/** The popover only. The phone sheet focuses itself, so the keyboard
	 *  does not open over it. */
	initialFocus?: boolean | RefObject<HTMLElement | null>;
	/** The popover only. */
	finalFocus?:
		| RefObject<HTMLElement | null>
		| (() => HTMLElement | false | null);
	/** The phone sheet only: where the focus goes once the sheet is gone,
	 *  such as back into a text that the sheet changed. A text field there
	 *  opens the keyboard, so leave it out for a sheet under another one. */
	sheetFinalFocus?: () => HTMLElement | false | null;
	"data-slot"?: string;
	children: ReactNode;
}

export function PopoverSheetContent({
	title,
	visibleTitle = false,
	side,
	align,
	sideOffset,
	anchor,
	className,
	initialFocus,
	finalFocus,
	sheetFinalFocus,
	"data-slot": dataSlot,
	children,
}: PopoverSheetContentProps) {
	// An explicit `undefined` would erase the default slot of the content,
	// which the calendar and other children style against.
	const slot = dataSlot === undefined ? {} : { "data-slot": dataSlot };
	if (usePopoverSheetMobile()) {
		return (
			<DrawerVirtualKeyboardProvider>
				<BottomSheetContent
					title={title}
					visibleTitle={visibleTitle}
					finalFocus={sheetFinalFocus}
					{...slot}
				>
					<DrawerBody className="px-2">{children}</DrawerBody>
				</BottomSheetContent>
			</DrawerVirtualKeyboardProvider>
		);
	}
	return (
		<PopoverContent
			aria-label={title}
			side={side}
			align={align}
			sideOffset={sideOffset}
			anchor={anchor}
			className={className}
			initialFocus={initialFocus}
			finalFocus={finalFocus}
			{...slot}
		>
			{children}
		</PopoverContent>
	);
}
