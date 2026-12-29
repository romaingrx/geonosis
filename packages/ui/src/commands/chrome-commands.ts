import { msg } from "@lingui/core/macro";
import { HelpIcon, PanelLeftIcon, SearchIcon } from "../icons";
import { COMMAND_GROUPS } from "./groups";
import {
	type CommandDef,
	type CommandId,
	type CommandRef,
	GLOBAL_NAMESPACE,
	type GlobalContext,
	toCommandId,
} from "./types";

/**
 * The global commands of `@geonosis/ui`. `defineCommands` adds them to the
 * global context of every catalog, so its check sees their keys.
 */
export const GEONOSIS_COMMAND_DEFS = {
	palette: {
		keys: ["Mod+K"],
		label: msg`Search`,
		icon: SearchIcon,
		group: COMMAND_GROUPS.Help,
		hideFrom: ["palette"],
	},
	shortcutsSheet: {
		// Linear's `?`. The typed hotkey string forbids `Shift`+punctuation,
		// so the `RawHotkey` object matches the typed `?` on any layout.
		keys: [{ shift: true, key: "?" }],
		label: msg`Shortcuts`,
		icon: HelpIcon,
		group: COMMAND_GROUPS.Help,
	},
	toggleSidebar: {
		keys: ["Mod+B"],
		label: msg`Toggle sidebar`,
		icon: PanelLeftIcon,
		group: COMMAND_GROUPS.Layout,
	},
	blurInput: {
		keys: ["Escape"],
		label: msg`Exit input`,
		group: COMMAND_GROUPS.Focus,
		onlyInTextField: true,
		hideFrom: ["palette", "shortcuts"],
	},
} as const satisfies Record<string, CommandDef>;

type ChromeName = keyof typeof GEONOSIS_COMMAND_DEFS;

/** The refs of the `@geonosis/ui` global commands. */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `Object.fromEntries` loses the type of each key.
export const GEONOSIS_COMMANDS = Object.fromEntries(
	Object.entries(GEONOSIS_COMMAND_DEFS).map(([name, def]) => [
		name,
		{ name, def },
	]),
) as {
	readonly [N in ChromeName]: CommandRef<
		GlobalContext,
		(typeof GEONOSIS_COMMAND_DEFS)[N]
	>;
};

/** The id of a global command of `@geonosis/ui`, for a trigger such as a sidebar row. */
export function chromeCommandId(name: ChromeName): CommandId {
	return toCommandId(GLOBAL_NAMESPACE, name);
}
