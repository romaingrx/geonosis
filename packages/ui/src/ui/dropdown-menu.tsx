import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { CheckIcon, ChevronRightIcon } from "lucide-react";
import type * as React from "react";
import { POPUP_MOTION } from "../lib/motion";
import { cn } from "../lib/utils";
import { useIsInsideModalSurface } from "./modal-surface-context";
import {
	OverlayLayerProvider,
	OverlayOpenProvider,
	useOverlayOpen,
} from "./overlay-layer";

function DropdownMenu<Payload = unknown>({
	modal,
	...props
}: MenuPrimitive.Root.Props<Payload>) {
	const insideModalSurface = useIsInsideModalSurface();
	const state = useOverlayOpen(props);
	return (
		<OverlayOpenProvider open={state.open} closeOnBack={state.closeOnBack}>
			<MenuPrimitive.Root<Payload>
				modal={modal ?? insideModalSurface}
				{...props}
				{...state.rootProps}
			/>
		</OverlayOpenProvider>
	);
}

function DropdownMenuPortal(props: MenuPrimitive.Portal.Props) {
	return <MenuPrimitive.Portal data-slot="dropdown-menu-portal" {...props} />;
}

function DropdownMenuTrigger<Payload = unknown>(
	props: MenuPrimitive.Trigger.Props<Payload>,
) {
	return (
		<MenuPrimitive.Trigger<Payload>
			data-slot="dropdown-menu-trigger"
			{...props}
		/>
	);
}

type DropdownMenuContentProps = MenuPrimitive.Popup.Props &
	Pick<
		MenuPrimitive.Positioner.Props,
		"side" | "align" | "sideOffset" | "alignOffset" | "collisionAvoidance"
	>;

function DropdownMenuContent({
	className,
	side = "bottom",
	align = "center",
	sideOffset = 4,
	alignOffset = 0,
	collisionAvoidance,
	children,
	...props
}: DropdownMenuContentProps) {
	// The portal holds the modal backdrop of Base UI. Its z-50 puts the
	// backdrop over the scrim of a sheet below.
	return (
		<MenuPrimitive.Portal className="relative z-50">
			<MenuPrimitive.Positioner
				className="isolate z-50 outline-hidden"
				side={side}
				align={align}
				sideOffset={sideOffset}
				alignOffset={alignOffset}
				collisionAvoidance={collisionAvoidance}
			>
				<MenuPrimitive.Popup
					data-slot="dropdown-menu-content"
					className={cn(
						POPUP_MOTION,
						"z-50 max-h-(--available-height) min-w-32 overflow-x-hidden overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md outline-hidden",
						className,
					)}
					{...props}
				>
					<OverlayLayerProvider kind="menu">{children}</OverlayLayerProvider>
				</MenuPrimitive.Popup>
			</MenuPrimitive.Positioner>
		</MenuPrimitive.Portal>
	);
}

function DropdownMenuGroup(props: MenuPrimitive.Group.Props) {
	return <MenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />;
}

const ITEM_CLASS =
	"relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-inset:pl-8 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive-tint data-[variant=destructive]:focus:text-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground data-[variant=destructive]:*:[svg]:text-destructive!";

function DropdownMenuItem({
	className,
	inset,
	variant = "default",
	...props
}: MenuPrimitive.Item.Props & {
	inset?: boolean;
	variant?: "default" | "destructive";
}) {
	return (
		<MenuPrimitive.Item
			data-slot="dropdown-menu-item"
			data-inset={inset}
			data-variant={variant}
			className={cn(ITEM_CLASS, className)}
			{...props}
		/>
	);
}

function DropdownMenuLinkItem({
	className,
	...props
}: MenuPrimitive.LinkItem.Props) {
	return (
		<MenuPrimitive.LinkItem
			data-slot="dropdown-menu-link-item"
			className={cn(ITEM_CLASS, className)}
			{...props}
		/>
	);
}

function DropdownMenuCheckboxItem({
	className,
	children,
	checkSide,
	closeOnClick = true,
	...props
}: MenuPrimitive.CheckboxItem.Props & {
	checkSide?: "left" | "right";
}) {
	return (
		<MenuPrimitive.CheckboxItem
			data-slot="dropdown-menu-checkbox-item"
			closeOnClick={closeOnClick}
			className={cn(
				"relative flex cursor-default items-center gap-2 rounded-sm py-1.5 pr-2 pl-8 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
				checkSide === "right" ? "pr-8 pl-2" : "pr-2 pl-8",
				className,
			)}
			{...props}
		>
			<span
				className={cn(
					"pointer-events-none absolute flex size-3.5 items-center justify-center",
					checkSide === "right" ? "right-2" : "left-2",
				)}
			>
				<MenuPrimitive.CheckboxItemIndicator>
					<CheckIcon className="size-4" />
				</MenuPrimitive.CheckboxItemIndicator>
			</span>
			{children}
		</MenuPrimitive.CheckboxItem>
	);
}

function DropdownMenuRadioGroup(props: MenuPrimitive.RadioGroup.Props) {
	return (
		<MenuPrimitive.RadioGroup
			data-slot="dropdown-menu-radio-group"
			{...props}
		/>
	);
}

function DropdownMenuRadioItem({
	className,
	children,
	closeOnClick = true,
	...props
}: MenuPrimitive.RadioItem.Props) {
	return (
		<MenuPrimitive.RadioItem
			data-slot="dropdown-menu-radio-item"
			closeOnClick={closeOnClick}
			className={cn(
				"relative flex cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground",
				className,
			)}
			{...props}
		>
			<span className="pointer-events-none absolute right-2 flex size-3.5 items-center justify-center">
				<MenuPrimitive.RadioItemIndicator>
					<CheckIcon className="size-4" />
				</MenuPrimitive.RadioItemIndicator>
			</span>
			{children}
		</MenuPrimitive.RadioItem>
	);
}

function DropdownMenuLabel({
	className,
	inset,
	...props
}: MenuPrimitive.GroupLabel.Props & {
	inset?: boolean;
}) {
	return (
		<MenuPrimitive.GroupLabel
			data-slot="dropdown-menu-label"
			data-inset={inset}
			className={cn(
				"px-2 py-1.5 text-sm font-medium data-inset:pl-8",
				className,
			)}
			{...props}
		/>
	);
}

function DropdownMenuSeparator({
	className,
	...props
}: MenuPrimitive.Separator.Props) {
	return (
		<MenuPrimitive.Separator
			data-slot="dropdown-menu-separator"
			className={cn("-mx-1 my-1 h-px bg-border", className)}
			{...props}
		/>
	);
}

function DropdownMenuShortcut({
	className,
	...props
}: React.ComponentProps<"span">) {
	return (
		<span
			data-slot="dropdown-menu-shortcut"
			className={cn(
				"ml-auto text-xs tracking-widest text-muted-foreground",
				className,
			)}
			{...props}
		/>
	);
}

function DropdownMenuSub(props: MenuPrimitive.SubmenuRoot.Props) {
	return <MenuPrimitive.SubmenuRoot {...props} />;
}

function DropdownMenuSubTrigger({
	className,
	inset,
	children,
	...props
}: MenuPrimitive.SubmenuTrigger.Props & {
	inset?: boolean;
}) {
	return (
		<MenuPrimitive.SubmenuTrigger
			data-slot="dropdown-menu-sub-trigger"
			data-inset={inset}
			className={cn(
				"flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-8 data-popup-open:bg-accent data-popup-open:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground",
				className,
			)}
			{...props}
		>
			{children}
			<ChevronRightIcon className="ml-auto size-4" />
		</MenuPrimitive.SubmenuTrigger>
	);
}

// At the edge of the viewport, a submenu shifts and stays level with its
// trigger. A flip of its alignment would move it away from the pointer.
const SUBMENU_COLLISION_AVOIDANCE = {
	align: "shift",
	fallbackAxisSide: "end",
} as const;

function DropdownMenuSubContent({
	className,
	side = "right",
	align = "start",
	sideOffset = 0,
	alignOffset = 0,
	collisionAvoidance = SUBMENU_COLLISION_AVOIDANCE,
	...props
}: DropdownMenuContentProps) {
	return (
		<MenuPrimitive.Portal>
			<MenuPrimitive.Positioner
				className="isolate z-50 outline-hidden"
				side={side}
				align={align}
				sideOffset={sideOffset}
				alignOffset={alignOffset}
				collisionAvoidance={collisionAvoidance}
			>
				<MenuPrimitive.Popup
					data-slot="dropdown-menu-sub-content"
					className={cn(
						POPUP_MOTION,
						"z-50 min-w-32 overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md outline-hidden",
						className,
					)}
					{...props}
				/>
			</MenuPrimitive.Positioner>
		</MenuPrimitive.Portal>
	);
}

export {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	type DropdownMenuContentProps,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuLinkItem,
	DropdownMenuPortal,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
};
