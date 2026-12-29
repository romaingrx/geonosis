import {
	commandSpec,
	type Scope,
	useActivateScope,
	useRegisterCommands,
} from "@geonosis/ui/commands";
import type { HighlightCursor } from "@geonosis/ui/data-table";
import { catalog, type ListContexts } from "./catalog";

interface ListCommands {
	hasRows: boolean;
	cursor: HighlightCursor;
	open: (id: string) => void;
}

export function useListCommands(
	scope: Scope<ListContexts>,
	{ hasRows, cursor, open }: ListCommands,
): void {
	const { nextRow, previousRow, openRow } = catalog.commands.entityList;
	useActivateScope(scope);
	useRegisterCommands(scope, [
		commandSpec(scope, nextRow, {
			enabled: hasRows,
			run: () => cursor.move("next"),
		}),
		commandSpec(scope, previousRow, {
			enabled: hasRows,
			run: () => cursor.move("previous"),
		}),
		commandSpec(scope, openRow, {
			enabled: hasRows,
			run: () => {
				const { id } = cursor.store.getState();
				// A closed group, or a new load, can hide the highlighted row.
				if (id !== undefined && cursor.focusHighlighted()) open(id);
			},
		}),
	]);
}
