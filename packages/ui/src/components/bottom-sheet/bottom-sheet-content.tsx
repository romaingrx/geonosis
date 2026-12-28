"use client";

import type { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { t } from "@lingui/core/macro";
import type { MouseEvent, ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import {
	DrawerClose,
	DrawerContent,
	DrawerSwipeHandle,
	DrawerTitle,
} from "../../ui/drawer";

export interface BottomSheetContentProps {
	/** Without it, name the sheet with `aria-label` or `aria-labelledby`. */
	title?: ReactNode;
	/** Without it, the heading is for a screen reader only. */
	visibleTitle?: boolean;
	className?: string;
	id?: string;
	"aria-label"?: string;
	"aria-labelledby"?: string;
	"data-slot"?: string;
	onClick?: (event: MouseEvent<HTMLDivElement>) => void;
	/** Where the focus goes once the sheet is gone. */
	finalFocus?: DrawerPrimitive.Popup.Props["finalFocus"];
	/** The parts below the heading, around one `DrawerBody`. */
	children: ReactNode;
}

/**
 * The frame of a phone sheet. It takes no initial focus: the sheet focuses
 * itself, so the keyboard does not open over it. A final focus can send the
 * caret back to a text once the sheet is gone.
 */
export function BottomSheetContent({
	title,
	visibleTitle = false,
	className,
	children,
	...props
}: BottomSheetContentProps) {
	return (
		<DrawerContent
			className={cn("pb-[calc(0.5rem+env(safe-area-inset-bottom))]", className)}
			{...props}
		>
			<DrawerSwipeHandle className="pb-2" />
			{title !== undefined && (
				<DrawerTitle
					className={
						visibleTitle ? cn(textVariants(), "truncate px-4 pb-2") : "sr-only"
					}
				>
					{title}
				</DrawerTitle>
			)}
			{children}
			{/* A screen reader or a keyboard on a phone needs a way out. */}
			<DrawerClose className="sr-only">{t`Close`}</DrawerClose>
		</DrawerContent>
	);
}
