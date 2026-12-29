"use client";

import type { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { useRender } from "@base-ui/react/use-render";
import { t } from "@lingui/core/macro";
import { createContext, useContext, useMemo, useRef } from "react";
import { CheckIcon, ChevronRightIcon } from "../../icons";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Drawer, DrawerBody, DrawerTrigger } from "../../ui/drawer";
import { BottomSheetContent } from "../bottom-sheet";
import { Text } from "../text";
import type {
	ActionMenuCheckboxItemProps,
	ActionMenuContentProps,
	ActionMenuGroupProps,
	ActionMenuItemProps,
	ActionMenuLabelProps,
	ActionMenuLinkItemProps,
	ActionMenuRadioGroupProps,
	ActionMenuSeparatorProps,
	ActionMenuSubProps,
} from "./action-menu-props";
import { ItemLabel } from "./item-label";
import { hasIconSlot, LeadingIcon } from "./leading-icon";

/** One sheet of the stack: the menu, or a submenu on top of it. */
interface SheetLevel {
	/** Closes this sheet and every sheet below it. */
	close: () => void;
}

const SheetLevelContext = createContext<SheetLevel | null>(null);

function useSheetLevel(): SheetLevel {
	const level = useContext(SheetLevelContext);
	if (!level) {
		throw new Error("ActionSheet parts must be rendered inside <ActionSheet>.");
	}
	return level;
}

function useCloseAfter(
	closeOnClick: boolean | undefined,
	onClick: (() => void) | undefined,
) {
	const { close } = useSheetLevel();
	return () => {
		onClick?.();
		if (closeOnClick !== false) close();
	};
}

const ROW_CLASS = cn(
	textVariants(),
	"flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left outline-hidden select-none focus-visible:bg-accent active:bg-accent disabled:pointer-events-none disabled:opacity-disabled data-[variant=destructive]:text-destructive data-[variant=destructive]:focus-visible:text-accent-foreground data-[variant=destructive]:active:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground data-[variant=destructive]:**:[svg]:text-destructive!",
);

export function ActionSheet<Payload>({
	handle,
	open,
	onOpenChange,
	children,
}: {
	handle: DrawerPrimitive.Handle<Payload> | undefined;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	children: DrawerPrimitive.Root.Props<Payload>["children"];
}) {
	const actionsRef = useRef<DrawerPrimitive.Root.Actions>(null);
	const level = useMemo<SheetLevel>(
		() => ({ close: () => actionsRef.current?.close() }),
		[],
	);
	return (
		<SheetLevelContext.Provider value={level}>
			<Drawer<Payload>
				handle={handle}
				actionsRef={actionsRef}
				open={open}
				onOpenChange={onOpenChange}
			>
				{children}
			</Drawer>
		</SheetLevelContext.Provider>
	);
}

export function ActionSheetContent({
	title,
	children,
}: Pick<ActionMenuContentProps, "title" | "children">) {
	return (
		<BottomSheetContent
			title={title ?? t`Actions`}
			visibleTitle={title !== undefined}
			// React events bubble through the React tree, so a click on an
			// item would otherwise reach a clickable row below the sheet.
			onClick={(event) => event.stopPropagation()}
		>
			<DrawerBody className="flex flex-col px-2">{children}</DrawerBody>
		</BottomSheetContent>
	);
}

export function ActionSheetItem({
	icon,
	description,
	variant,
	disabled,
	className,
	closeOnClick,
	onClick,
	children,
}: ActionMenuItemProps) {
	const handleClick = useCloseAfter(closeOnClick, onClick);
	return (
		<button
			type="button"
			data-variant={variant}
			disabled={disabled}
			onClick={handleClick}
			className={cn(ROW_CLASS, className)}
		>
			{icon ? <LeadingIcon icon={icon} /> : null}
			<ItemLabel description={description}>{children}</ItemLabel>
		</button>
	);
}

export function ActionSheetLinkItem({
	icon,
	description,
	render,
	className,
	children,
}: ActionMenuLinkItemProps) {
	// Close also after a modifier click opens a new tab.
	const handleClick = useCloseAfter(true, undefined);
	return useRender({
		render,
		props: {
			onClick: handleClick,
			className: cn(ROW_CLASS, className),
			children: (
				<>
					{icon ? <LeadingIcon icon={icon} /> : null}
					<ItemLabel description={description}>{children}</ItemLabel>
				</>
			),
		},
	});
}

export function ActionSheetCheckboxItem({
	checked,
	onCheckedChange,
	onClick,
	closeOnClick,
	disabled,
	className,
	children,
}: ActionMenuCheckboxItemProps) {
	const handleClick = useCloseAfter(closeOnClick ?? false, () => {
		onCheckedChange?.(!checked);
		onClick?.();
	});
	return (
		<button
			type="button"
			aria-pressed={checked}
			disabled={disabled}
			onClick={handleClick}
			className={cn(ROW_CLASS, className)}
		>
			<span className="flex flex-1 items-center gap-3 truncate">
				{children}
			</span>
			<CheckIcon className={cn("text-foreground", !checked && "invisible")} />
		</button>
	);
}

export function ActionSheetRadioGroup<Value extends string>({
	value,
	onValueChange,
	options,
}: ActionMenuRadioGroupProps<Value>) {
	const { close } = useSheetLevel();
	const iconSlot = hasIconSlot(options);
	return options.map((option) => (
		<button
			key={option.value}
			type="button"
			aria-pressed={option.value === value}
			onClick={() => {
				onValueChange(option.value);
				close();
			}}
			className={ROW_CLASS}
		>
			{iconSlot && <LeadingIcon icon={option.icon} />}
			<span className="flex-1 truncate">{option.label}</span>
			<CheckIcon
				className={cn("text-foreground", option.value !== value && "invisible")}
			/>
		</button>
	));
}

export function ActionSheetSeparator({ className }: ActionMenuSeparatorProps) {
	return (
		<hr data-menu-separator="" className={cn("m-1 border-border", className)} />
	);
}

export function ActionSheetGroup({ children }: ActionMenuGroupProps) {
	return <div className="flex flex-col">{children}</div>;
}

export function ActionSheetLabel({
	className,
	children,
}: ActionMenuLabelProps) {
	return (
		<Text
			as="div"
			size="caption"
			tone="muted"
			weight="medium"
			className={cn("px-3 pt-2 pb-1", className)}
		>
			{children}
		</Text>
	);
}

/** A sheet on top of the menu. A swipe or Back closes only this sheet. */
export function ActionSheetSub({
	label,
	icon,
	disabled,
	children,
}: ActionMenuSubProps) {
	const below = useSheetLevel();
	const actionsRef = useRef<DrawerPrimitive.Root.Actions>(null);
	const level = useMemo<SheetLevel>(
		() => ({
			close: () => {
				actionsRef.current?.close();
				below.close();
			},
		}),
		[below],
	);
	return (
		<Drawer actionsRef={actionsRef}>
			<DrawerTrigger disabled={disabled} className={ROW_CLASS}>
				{icon ? <LeadingIcon icon={icon} /> : null}
				<span className="flex-1 truncate">{label}</span>
				<ChevronRightIcon />
			</DrawerTrigger>
			<SheetLevelContext.Provider value={level}>
				<ActionSheetContent title={label}>{children}</ActionSheetContent>
			</SheetLevelContext.Provider>
		</Drawer>
	);
}
