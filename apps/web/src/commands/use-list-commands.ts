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
	/** The arrow keys scroll the page and do not move through the rows. */
	isSection: boolean;
	cursor: HighlightCursor;
	open: (id: string) => void;
}

export function useListCommands(
	scope: Scope<ListContexts>,
	{ hasRows, isSection, cursor, open }: ListCommands,
): void {
	const { nextRow, previousRow, openRow, arrowDown, arrowUp } =
		catalog.commands.entityList;
	const next = () => cursor.move("next");
	const previous = () => cursor.move("previous");
	useActivateScope(scope);
	useRegisterCommands(scope, [
		commandSpec(scope, nextRow, {
			enabled: hasRows,
			run: next,
		}),
		commandSpec(scope, arrowDown, {
			enabled: hasRows && !isSection,
			run: next,
		}),
		commandSpec(scope, previousRow, {
			enabled: hasRows,
			run: previous,
		}),
		commandSpec(scope, arrowUp, {
			enabled: hasRows && !isSection,
			run: previous,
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
