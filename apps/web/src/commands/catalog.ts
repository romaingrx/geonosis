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

const EDIT_GROUP: CommandGroup = { id: "edit", label: msg`Edit` };

export const catalog = defineCommands({
	global: {
		commands: {
			goToIssues: {
				keys: [[NAV_PREFIX, "I"]],
				group: COMMAND_GROUPS.Navigation,
			},
			goToGoals: {
				keys: [[NAV_PREFIX, "G"]],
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
			signOut: {},
			/** On the words that a person selected, on any page. */
			comment: {
				keys: ["Mod+Alt+M"],
				label: msg`Comment`,
				group: EDIT_GROUP,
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
				keys: ["J"],
				label: msg`Next row`,
				group: LIST_GROUP,
				hideFrom: ["palette"],
			},
			previousRow: {
				keys: ["K"],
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
			// Apart from J and K, because a list inside a longer page leaves them to the page.
			arrowDown: {
				keys: ["ArrowDown"],
				label: msg`Next row`,
				group: LIST_GROUP,
				hideFrom: ["palette", "shortcuts"],
			},
			arrowUp: {
				keys: ["ArrowUp"],
				label: msg`Previous row`,
				group: LIST_GROUP,
				hideFrom: ["palette", "shortcuts"],
			},
		},
	},
	/** A page of a record can list others, so the keys of a list work there too. */
	entityDetail: {
		extends: "entityList",
		commands: {
			back: {
				keys: ["Escape"],
				label: msg`Go back`,
				group: COMMAND_GROUPS.Navigation,
				hideFrom: ["palette"],
			},
		},
	},
	goalDetail: {
		extends: "entityDetail",
		commands: {
			edit: {
				keys: ["E"],
				label: msg`Edit goal`,
				group: EDIT_GROUP,
			},
			newIssue: {
				keys: [[NEW_PREFIX, "I"]],
				label: msg`New issue`,
				group: COMMAND_GROUPS.Create,
			},
		},
	},
	issueDetail: {
		extends: "entityDetail",
		commands: {
			editDescription: {
				keys: ["E"],
				label: msg`Edit description`,
				group: EDIT_GROUP,
			},
		},
	},
	/** The window with the versions of any document. */
	documentVersion: {
		extends: "global",
		commands: {
			nextChange: {
				keys: ["J"],
				label: msg`Next change`,
				group: COMMAND_GROUPS.Navigation,
				hideFrom: ["palette"],
			},
			previousChange: {
				keys: ["K"],
				label: msg`Previous change`,
				group: COMMAND_GROUPS.Navigation,
				hideFrom: ["palette"],
			},
			restore: {
				keys: ["R"],
				label: msg`Restore this version`,
				group: EDIT_GROUP,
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
