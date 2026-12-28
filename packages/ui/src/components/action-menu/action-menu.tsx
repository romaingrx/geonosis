"use client";

import type { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu";
import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { t } from "@lingui/core/macro";
import type { PropsWithChildren, ReactElement, ReactNode } from "react";
import {
	Children,
	createContext,
	Fragment,
	isValidElement,
	useContext,
} from "react";
import { useIsMobile } from "../../hooks/use-mobile";
import { type IconLike, MoreIcon } from "../../icons";
import type { ShortcutChips } from "../../lib/shortcut-format";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuTrigger,
} from "../../ui/context-menu";
import { DrawerTrigger } from "../../ui/drawer";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuLinkItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "../../ui/dropdown-menu";
import { KbdSequence } from "../../ui/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/tooltip";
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
import {
	ActionSheet,
	ActionSheetCheckboxItem,
	ActionSheetContent,
	ActionSheetGroup,
	ActionSheetItem,
	ActionSheetLabel,
	ActionSheetLinkItem,
	ActionSheetRadioGroup,
	ActionSheetSeparator,
	ActionSheetSub,
} from "./action-sheet";
import { ItemLabel } from "./item-label";
import { hasIconSlot, LeadingIcon } from "./leading-icon";

/** On a phone, a dropdown `ActionMenu` renders the `sheet` variant: a
 *  bottom sheet with a list of buttons. It has no `role=menu` and no
 *  typeahead. */
export type ActionMenuVariant = "dropdown" | "context" | "sheet";

const ActionMenuVariantContext = createContext<ActionMenuVariant | null>(null);

function useActionMenuVariant(): ActionMenuVariant {
	const variant = useContext(ActionMenuVariantContext);
	if (!variant) {
		throw new Error(
			"ActionMenu subcomponents must be rendered inside <ActionMenu>.",
		);
	}
	return variant;
}

function useDropdownVariant(): "dropdown" | "sheet" {
	return useIsMobile() ? "sheet" : "dropdown";
}

/** Lets triggers outside a dropdown `ActionMenu` open it, each with its
 *  own payload. */
export class ActionMenuHandle<Payload> {
	readonly menu = MenuPrimitive.createHandle<Payload>();
	readonly sheet = DrawerPrimitive.createHandle<Payload>();

	close(): void {
		this.menu.close();
		this.sheet.close();
	}
}

type PayloadChildren<Payload> =
	| ReactNode
	| ((args: { payload: Payload | undefined }) => ReactNode);

/** A command can open the menu from outside. */
type ControlledOpen =
	| { open: boolean; onOpenChange: (open: boolean) => void }
	| { open?: never; onOpenChange?: never };

type DropdownActionMenuProps<Payload> = ControlledOpen & {
	variant?: "dropdown";
	/** The dropdown only. A sheet is always modal. */
	modal?: boolean;
	/** The children then render from the payload of the trigger. */
	handle?: ActionMenuHandle<Payload>;
	children: PayloadChildren<Payload>;
};

interface ContextActionMenuProps {
	variant: "context";
	children: ReactNode;
	onOpenChange?: (
		open: boolean,
		details: ContextMenuPrimitive.Root.ChangeEventDetails,
	) => void;
	open?: boolean;
}

export type ActionMenuProps<Payload = unknown> =
	| DropdownActionMenuProps<Payload>
	| ContextActionMenuProps;

export function ActionMenu<Payload = unknown>(props: ActionMenuProps<Payload>) {
	const dropdownVariant = useDropdownVariant();
	// A context menu wraps its trigger content, which must stay. So it
	// renders even when empty.
	if (props.variant === "context") {
		return (
			<ActionMenuVariantContext.Provider value="context">
				<ContextMenu open={props.open} onOpenChange={props.onOpenChange}>
					{props.children}
				</ContextMenu>
			</ActionMenuVariantContext.Provider>
		);
	}
	// A dropdown with nothing actionable renders no "empty ⋯" button.
	if (
		typeof props.children !== "function" &&
		!hasActionableContent(props.children)
	) {
		return null;
	}
	return (
		<ActionMenuVariantContext.Provider value={dropdownVariant}>
			{dropdownVariant === "sheet" ? (
				<ActionSheet<Payload>
					handle={props.handle?.sheet}
					open={props.open}
					onOpenChange={props.onOpenChange}
				>
					{props.children}
				</ActionSheet>
			) : (
				<DropdownMenu<Payload>
					handle={props.handle?.menu}
					modal={props.modal}
					open={props.open}
					onOpenChange={props.onOpenChange}
				>
					{props.children}
				</DropdownMenu>
			)}
		</ActionMenuVariantContext.Provider>
	);
}

function hasActionableContent(children: ReactNode): boolean {
	// oxlint-disable-next-line react/no-react-children -- the menu hides its button when no child is an action.
	const contentNode = Children.toArray(children).find(
		(child): child is ReactElement<PropsWithChildren> =>
			isValidElement<PropsWithChildren>(child) &&
			child.type === ActionMenuContent,
	);
	// No content child yet: defer to the menu.
	if (!contentNode) return true;
	return hasMenuItems(contentNode.props.children);
}

/**
 * Whether menu content holds an item. The check is best-effort:
 * conditional items and fragments are walked, but opaque wrapper
 * components (e.g. `<ContactMenuItems />`) are assumed to render items.
 * Those wrappers should return `null` when they have no items.
 */
export function hasMenuItems(node: ReactNode): boolean {
	// oxlint-disable-next-line react/no-react-children -- the menu hides its button when no child is an action.
	return Children.toArray(node).some((child) => {
		if (!isValidElement<PropsWithChildren>(child)) return false;
		const type = child.type;
		// References resolve at call time — the module is fully evaluated by
		// the time any component renders, so forward references to the item
		// functions below are safe and need no registry / hoisting dance.
		if (
			type === ActionMenuItem ||
			type === ActionMenuLinkItem ||
			type === ActionMenuCheckboxItem ||
			type === ActionMenuRadioGroup ||
			type === ActionMenuSub
		) {
			return true;
		}
		if (type === Fragment || type === ActionMenuGroup) {
			return hasMenuItems(child.props.children);
		}
		if (type === ActionMenuSeparator || type === ActionMenuLabel) {
			return false;
		}
		// Opaque custom component — assume it renders items rather than
		// accidentally hiding menus whose callers deliberately wrapped their
		// items in a feature-level subtree.
		return true;
	});
}

export interface ActionMenuTriggerProps<Payload = unknown> {
	/** The element that opens the menu. Without it and without children,
	 *  the dropdown variant renders a ghost icon button. */
	render?: ReactElement;
	/** Set to `false` when the dropdown variant renders an element that is
	 *  not a `<button>`. */
	nativeButton?: boolean;
	children?: ReactNode;
	className?: string;
	disabled?: boolean;
	/** Aria label used by the default icon button (dropdown variant with no children). */
	label?: string;
	/** Shown on hover and focus. Style the open menu with `aria-expanded`:
	 *  `data-popup-open` also marks the open tooltip. */
	tooltip?: ReactNode;
	/** The handle of a dropdown `ActionMenu` that this trigger opens from
	 *  outside it. */
	handle?: ActionMenuHandle<Payload>;
	/** What the handle's menu renders from when this trigger opens it. */
	payload?: Payload;
}

export function ActionMenuTrigger<Payload = unknown>({
	render,
	nativeButton,
	children,
	className,
	disabled,
	label = t`Open menu`,
	tooltip,
	handle,
	payload,
}: ActionMenuTriggerProps<Payload>) {
	const contextVariant = useContext(ActionMenuVariantContext);
	const dropdownVariant = useDropdownVariant();
	const variant = handle ? dropdownVariant : contextVariant;
	if (!variant) {
		throw new Error(
			"ActionMenuTrigger must be inside <ActionMenu> or have its handle.",
		);
	}
	const element =
		render ??
		(variant !== "context" && !children
			? defaultTriggerButton(label)
			: undefined);
	const triggerRender = tooltip ? <TooltipTrigger render={element} /> : element;
	const triggerProps = {
		render: triggerRender,
		payload,
		nativeButton,
		className,
		disabled,
		children,
	};
	const trigger =
		variant === "context" ? (
			<ContextMenuTrigger render={triggerRender} className={className}>
				{children}
			</ContextMenuTrigger>
		) : variant === "sheet" ? (
			<DrawerTrigger<Payload> handle={handle?.sheet} {...triggerProps} />
		) : (
			<DropdownMenuTrigger<Payload> handle={handle?.menu} {...triggerProps} />
		);
	if (!tooltip) return trigger;
	return (
		<Tooltip>
			{trigger}
			<TooltipContent>{tooltip}</TooltipContent>
		</Tooltip>
	);
}

function defaultTriggerButton(label: string): ReactElement {
	return (
		<Button
			variant="ghost"
			size="icon"
			aria-label={label}
			onClick={(event) => event.stopPropagation()}
			onKeyDown={(event) => {
				if (event.key === "Enter" || event.key === " ") {
					event.stopPropagation();
				}
			}}
		>
			<MoreIcon className="size-4" />
		</Button>
	);
}

export function ActionMenuContent({
	title,
	children,
	...props
}: ActionMenuContentProps) {
	const variant = useActionMenuVariant();
	if (variant === "sheet") {
		return <ActionSheetContent title={title}>{children}</ActionSheetContent>;
	}
	const Content =
		variant === "context" ? ContextMenuContent : DropdownMenuContent;
	return (
		<Content onClick={stopPropagation} {...props}>
			{children}
		</Content>
	);
}

// React events bubble through the React tree, not the DOM tree, so clicks
// on portaled items would otherwise reach ancestors like a clickable row.
function stopPropagation(event: { stopPropagation: () => void }) {
	event.stopPropagation();
}

export function ActionMenuItem({
	icon: Icon,
	shortcut,
	description,
	children,
	...props
}: ActionMenuItemProps) {
	const variant = useActionMenuVariant();
	if (variant === "sheet") {
		return (
			<ActionSheetItem icon={Icon} description={description} {...props}>
				{children}
			</ActionSheetItem>
		);
	}
	return (
		<DropdownMenuItem {...props}>
			{renderItemBody(Icon, shortcut, children, description)}
		</DropdownMenuItem>
	);
}

/** A menu item that navigates. */
export function ActionMenuLinkItem({
	icon: Icon,
	description,
	children,
	...props
}: ActionMenuLinkItemProps) {
	const variant = useActionMenuVariant();
	if (variant === "sheet") {
		return (
			<ActionSheetLinkItem icon={Icon} description={description} {...props}>
				{children}
			</ActionSheetLinkItem>
		);
	}
	// Base UI keeps the menu open after a link click. Close it like the other
	// items, also after a modifier click opens a new tab.
	return (
		<DropdownMenuLinkItem closeOnClick {...props}>
			{renderItemBody(Icon, undefined, children, description)}
		</DropdownMenuLinkItem>
	);
}

function renderItemBody(
	Icon: IconLike | undefined,
	shortcut: ShortcutChips | null | undefined,
	children: ReactNode,
	description?: ReactNode,
): ReactNode {
	return (
		<>
			{Icon ? <LeadingIcon icon={Icon} /> : null}
			<ItemLabel description={description}>{children}</ItemLabel>
			{shortcut && shortcut.length > 0 ? (
				<KbdSequence chips={shortcut} className="ml-auto" />
			) : null}
		</>
	);
}

export function ActionMenuCheckboxItem({
	onCheckedChange,
	...props
}: ActionMenuCheckboxItemProps) {
	const variant = useActionMenuVariant();
	if (variant === "sheet") {
		return (
			<ActionSheetCheckboxItem onCheckedChange={onCheckedChange} {...props} />
		);
	}
	return (
		<DropdownMenuCheckboxItem
			onCheckedChange={(checked) => onCheckedChange?.(checked)}
			{...props}
		/>
	);
}

/** One choice among options. A pick closes the menu. */
export function ActionMenuRadioGroup<Value extends string>(
	props: ActionMenuRadioGroupProps<Value>,
) {
	const variant = useActionMenuVariant();
	if (variant === "sheet") return <ActionSheetRadioGroup {...props} />;
	const iconSlot = hasIconSlot(props.options);
	return (
		<DropdownMenuRadioGroup
			value={props.value}
			onValueChange={(next: Value) => props.onValueChange(next)}
		>
			{props.options.map((option) => (
				<DropdownMenuRadioItem key={option.value} value={option.value}>
					{iconSlot && <LeadingIcon icon={option.icon} />}
					<span className="truncate">{option.label}</span>
				</DropdownMenuRadioItem>
			))}
		</DropdownMenuRadioGroup>
	);
}

/**
 * Splits two sections of a menu. A section whose items all hide leaves a
 * separator at an edge or beside another separator: the separator hides
 * then, so a menu puts one between its sections with no check.
 */
export function ActionMenuSeparator({ className }: ActionMenuSeparatorProps) {
	const variant = useActionMenuVariant();
	const trimmed = cn(SEPARATOR_TRIM, className);
	if (variant === "sheet") return <ActionSheetSeparator className={trimmed} />;
	return <DropdownMenuSeparator data-menu-separator="" className={trimmed} />;
}

// Hide a separator with no item before it, with no item after it, or
// with another separator right after it.
const SEPARATOR_TRIM = [
	"[&:not(:not([data-menu-separator])~&)]:hidden",
	"[&:not(:has(~:not([data-menu-separator])))]:hidden",
	"[&:has(+[data-menu-separator])]:hidden",
].join(" ");

export function ActionMenuLabel(props: ActionMenuLabelProps) {
	const variant = useActionMenuVariant();
	if (variant === "sheet") return <ActionSheetLabel {...props} />;
	return <DropdownMenuLabel {...props} />;
}

export function ActionMenuGroup(props: ActionMenuGroupProps) {
	const variant = useActionMenuVariant();
	if (variant === "sheet") return <ActionSheetGroup {...props} />;
	return <DropdownMenuGroup {...props} />;
}

/** A submenu. On a phone, it is a sheet on top of the menu sheet. */
export function ActionMenuSub(props: ActionMenuSubProps) {
	const variant = useActionMenuVariant();
	if (variant === "sheet") return <ActionSheetSub {...props} />;
	const { label, icon: Icon, disabled, children } = props;
	return (
		<DropdownMenuSub>
			<DropdownMenuSubTrigger disabled={disabled}>
				{Icon ? <LeadingIcon icon={Icon} /> : null}
				{label}
			</DropdownMenuSubTrigger>
			<DropdownMenuSubContent onClick={stopPropagation}>
				{children}
			</DropdownMenuSubContent>
		</DropdownMenuSub>
	);
}
