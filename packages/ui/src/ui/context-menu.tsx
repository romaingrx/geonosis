import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu";
import {
	DropdownMenuContent,
	type DropdownMenuContentProps,
} from "./dropdown-menu";
import { OverlayOpenProvider, useOverlayOpen } from "./overlay-layer";

function ContextMenu(props: ContextMenuPrimitive.Root.Props) {
	const state = useOverlayOpen(props);
	return (
		<OverlayOpenProvider open={state.open} closeOnBack={state.closeOnBack}>
			<ContextMenuPrimitive.Root {...props} {...state.rootProps} />
		</OverlayOpenProvider>
	);
}

function ContextMenuTrigger(props: ContextMenuPrimitive.Trigger.Props) {
	return (
		<ContextMenuPrimitive.Trigger data-slot="context-menu-trigger" {...props} />
	);
}

// At the edge of the viewport, the menu flips to the other side of the
// pointer, so it does not cover the pointer.
const CONTEXT_MENU_COLLISION_AVOIDANCE = {
	side: "flip",
	align: "shift",
	fallbackAxisSide: "none",
} as const;

/** The popup at the pointer. Base UI builds the parts of a context menu from
 *  the parts of a menu, so the items inside are the `DropdownMenu` items. */
function ContextMenuContent(props: DropdownMenuContentProps) {
	return (
		<DropdownMenuContent
			data-slot="context-menu-content"
			side="right"
			align="start"
			sideOffset={2}
			collisionAvoidance={CONTEXT_MENU_COLLISION_AVOIDANCE}
			{...props}
		/>
	);
}

export { ContextMenu, ContextMenuContent, ContextMenuTrigger };
