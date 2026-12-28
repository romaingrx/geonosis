import {
	commandSpec,
	type Scope,
	useActivateScope,
	useRegisterCommands,
} from "@geonosis/ui/commands";
import type { HighlightCursor } from "@geonosis/ui/data-table";
import { catalog, type ListContexts } from "./catalog";

interface ListCommands {
	/** The highlight that the list shows. */
	cursor: HighlightCursor;
	/** Opens the row with this id. */
	open: (id: string) => void;
}

/** Gives a list its keys while its page is open. */
export function useListCommands(
	scope: Scope<ListContexts>,
	{ cursor, open }: ListCommands,
): void {
	const { next, previous, open: openRow } = catalog.commands.list;
	useActivateScope(scope);
	useRegisterCommands(scope, [
		commandSpec(scope, next, { run: () => cursor.move("next") }),
		commandSpec(scope, previous, { run: () => cursor.move("previous") }),
		commandSpec(scope, openRow, {
			run: () => {
				const { id } = cursor.store.getState();
				// A closed group, or a new load, can hide the highlighted row.
				if (id !== undefined && cursor.focusHighlighted()) open(id);
			},
		}),
	]);
}
