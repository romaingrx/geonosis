import type { ReactElement, ReactNode } from "react";
import type { IconLike } from "../../icons";
import type { ShortcutChips } from "../../lib/shortcut-format";

export interface ActionMenuContentProps {
	/** The heading of the phone sheet, e.g. the name of the record. The
	 *  dropdown and the context menu do not show it. */
	title?: ReactNode;
	side?: "top" | "bottom" | "left" | "right";
	align?: "start" | "center" | "end";
	sideOffset?: number;
	/** Styles the popup. The phone sheet ignores it, and the placement. */
	className?: string;
	/** Set to `false` when an item opens another surface. The dropdown then
	 *  does not take the focus back to its trigger as it closes. The phone
	 *  sheet ignores it. */
	finalFocus?: boolean;
	children?: ReactNode;
}

export interface ActionMenuItemProps {
	/**
	 * Leading icon. When provided, renders inside a fixed-size slot so
	 * text alignment stays consistent across items regardless of each
	 * icon's visual fill (lucide icons vary from ~40% to ~85% of their
	 * viewBox). Prefer this over `<Icon/>` as a child for menu items.
	 */
	icon?: IconLike;
	/**
	 * Per-step chip array (e.g. `["⌘⇧C"]` or `["G", "L"]`) — rendered as
	 * a `<KbdSequence>` on the right. Pairs naturally with
	 * `useCommandShortcut(id)` from `@geonosis/ui/commands` so the same
	 * registry entry drives both the keyboard binding and the menu's
	 * chip. Pass `null` / `undefined` to omit the chip. A phone has no
	 * keyboard, so the sheet does not show it.
	 */
	shortcut?: ShortcutChips | null;
	/** A second line under the label that tells what the item does. */
	description?: ReactNode;
	variant?: "default" | "destructive";
	disabled?: boolean;
	/** Set to `false` to keep the menu open after a click. */
	closeOnClick?: boolean;
	onClick?: () => void;
	className?: string;
	children: ReactNode;
}

export interface ActionMenuLinkItemProps {
	/** Leading icon, in the slot of `<ActionMenuItem>`. */
	icon?: IconLike;
	/** A second line under the label that tells what the item does. */
	description?: ReactNode;
	/** The router link, so a modifier click opens a new tab. */
	render: ReactElement;
	className?: string;
	children: ReactNode;
}

export interface ActionMenuCheckboxItemProps {
	checked: boolean;
	onCheckedChange?: (checked: boolean) => void;
	onClick?: () => void;
	/** Set to `true` to close the menu after a click. */
	closeOnClick?: boolean;
	/** The side of the check in the dropdown. The sheet puts it on the right. */
	checkSide?: "left" | "right";
	disabled?: boolean;
	className?: string;
	children: ReactNode;
}

interface ActionMenuRadioOption<Value extends string> {
	value: Value;
	label: ReactNode;
	icon?: IconLike;
}

export interface ActionMenuRadioGroupProps<Value extends string> {
	/** The checked option. `null` checks none. */
	value: Value | null;
	onValueChange: (value: Value) => void;
	options: ReadonlyArray<ActionMenuRadioOption<Value>>;
}

export interface ActionMenuSeparatorProps {
	className?: string;
}

export interface ActionMenuLabelProps {
	className?: string;
	children: ReactNode;
}

export interface ActionMenuGroupProps {
	children: ReactNode;
}

export interface ActionMenuSubProps {
	/** The text of the item that opens the submenu, and the heading of
	 *  the phone sheet. */
	label: ReactNode;
	/**
	 * Leading icon — rendered in the same fixed-size slot as
	 * `<ActionMenuItem>` so the text column stays aligned across rows.
	 */
	icon?: IconLike;
	disabled?: boolean;
	/** The items of the submenu. */
	children: ReactNode;
}
