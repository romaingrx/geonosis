import {
	COMMAND_GROUPS,
	type CatalogContexts,
	type CommandGroup,
	defineCommands,
	NAV_PREFIX,
	NEW_PREFIX,
} from "@geonosis/ui/commands";
import { msg } from "@lingui/core/macro";

const LIST_GROUP: CommandGroup = { id: "list", label: msg`List` };

export const catalog = defineCommands({
	global: {
		commands: {
			goToIssues: {
				keys: [[NAV_PREFIX, "I"]],
				group: COMMAND_GROUPS.Navigation,
			},
			goToWaiting: {
				keys: [[NAV_PREFIX, "W"]],
				group: COMMAND_GROUPS.Navigation,
			},
			goToMap: {
				keys: [[NAV_PREFIX, "M"]],
				group: COMMAND_GROUPS.Navigation,
			},
			goToSettings: {
				keys: [[NAV_PREFIX, "S"]],
				group: COMMAND_GROUPS.Navigation,
			},
			goToPreferences: {
				keys: [[NAV_PREFIX, "P"]],
				group: COMMAND_GROUPS.Navigation,
			},
			newGoal: {
				keys: [[NEW_PREFIX, "G"]],
				group: COMMAND_GROUPS.Create,
			},
		},
	},
	/** Hidden from the palette, because they act on the row under it. */
	entityList: {
		extends: "global",
		commands: {
			nextRow: {
				keys: ["J", "ArrowDown"],
				label: msg`Next row`,
				group: LIST_GROUP,
				hideFrom: ["palette"],
			},
			previousRow: {
				keys: ["K", "ArrowUp"],
				label: msg`Previous row`,
				group: LIST_GROUP,
				hideFrom: ["palette"],
			},
			openRow: {
				keys: ["Enter"],
				label: msg`Open the row`,
				group: LIST_GROUP,
				hideFrom: ["palette"],
			},
		},
	},
	entityDetail: {
		extends: "global",
		commands: {
			back: {
				keys: ["Escape"],
				label: msg`Back to the list`,
				group: COMMAND_GROUPS.Navigation,
				hideFrom: ["palette"],
			},
		},
	},
	issueCode: {
		extends: "global",
		commands: {
			backToIssue: {
				keys: ["Escape"],
				label: msg`Back to the issue`,
				group: COMMAND_GROUPS.Navigation,
				hideFrom: ["palette"],
			},
		},
	},
	goalDetail: {
		extends: "entityDetail",
		commands: {
			newIssue: {
				keys: [[NEW_PREFIX, "I"]],
				label: msg`New issue`,
				group: COMMAND_GROUPS.Create,
			},
		},
	},
	mapPart: {
		extends: "global",
		commands: {
			close: {
				keys: ["Escape"],
				label: msg`Close the part`,
				group: COMMAND_GROUPS.Navigation,
				hideFrom: ["palette"],
			},
		},
	},
});

export type ListContexts = CatalogContexts<typeof catalog, "entityList">;
export type DetailContexts = CatalogContexts<typeof catalog, "entityDetail">;
