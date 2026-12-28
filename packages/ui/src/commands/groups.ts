import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

/**
 * A section of `<ShortcutsSheet>`. Declare each group once, as a module
 * constant: the registry compares `group` by identity, so an inline
 * object would trip the metadata drift guard.
 */
export interface CommandGroup {
	readonly id: string;
	readonly label: MessageDescriptor;
}

/**
 * The groups that every app shares. The app declares its own
 * groups; an entity lane takes its group from its descriptor.
 *
 *  - `Navigation` — chord shortcuts that jump between routes. Owns
 *    every binding whose first step is `NAV_PREFIX`.
 *  - `Create` — the commands that open a create form.
 *  - `Help` — discoverability commands (shortcuts sheet, feedback).
 *  - `Focus` / `Layout` — chrome utilities (Escape-to-blur, sidebar).
 */
export const COMMAND_GROUPS = {
	Navigation: { id: "navigation", label: msg`Go to` },
	Create: { id: "create", label: msg`Create` },
	Help: { id: "help", label: msg`Help` },
	Focus: { id: "focus", label: msg`Focus` },
	Layout: { id: "layout", label: msg`Layout` },
} as const satisfies Record<string, CommandGroup>;

/** The section of commands registered without a `group`. */
export const DEFAULT_COMMAND_GROUP: CommandGroup = {
	id: "general",
	label: msg`General`,
};
