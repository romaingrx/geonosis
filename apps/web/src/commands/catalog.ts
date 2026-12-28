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
	/** Hidden from the palette, because they act on the row under it. */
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
