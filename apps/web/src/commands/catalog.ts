import {
	COMMAND_GROUPS,
	type CatalogContexts,
	type CommandGroup,
	defineCommands,
	NAV_PREFIX,
} from "@geonosis/ui/commands";
import { BulletListIcon } from "@geonosis/ui/icons";
import { msg } from "@lingui/core/macro";

const LIST_GROUP: CommandGroup = { id: "list", label: msg`List` };

/** Every command of the app, with its keys. The app does not start when two
 *  commands that are live together share a key. */
export const catalog = defineCommands({
	global: {
		commands: {
			goToIssues: {
				keys: [[NAV_PREFIX, "I"]],
				label: msg`Issues`,
				icon: BulletListIcon,
				group: COMMAND_GROUPS.Navigation,
			},
		},
	},
	/** A page that shows a list. The palette hides these commands, because
	 *  they act on the row under the palette. */
	list: {
		extends: "global",
		commands: {
			next: {
				keys: ["J", "ArrowDown"],
				label: msg`Next row`,
				group: LIST_GROUP,
				hideFrom: ["palette"],
			},
			previous: {
				keys: ["K", "ArrowUp"],
				label: msg`Previous row`,
				group: LIST_GROUP,
				hideFrom: ["palette"],
			},
			open: {
				keys: ["Enter"],
				label: msg`Open the row`,
				group: LIST_GROUP,
				hideFrom: ["palette"],
			},
		},
	},
});

export type ListContexts = CatalogContexts<typeof catalog, "list">;
