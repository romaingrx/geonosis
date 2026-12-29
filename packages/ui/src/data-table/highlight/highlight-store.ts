import { createStore, type StoreApi, useStore } from "zustand";
import { NO_IDS, type Selection, selectionOf, withoutItems } from "./selection";

/** The one highlighted item of a list, and the selected items. One state holds both, so a range step moves the highlight
 *  and the selection in one write. */
interface HighlightState {
	readonly id: string | undefined;
	/** `null` while no item is selected. */
	readonly selection: Selection | null;
}

export type HighlightStore = StoreApi<HighlightState>;

export function createHighlightStore(): HighlightStore {
	return createStore<HighlightState>()(() => ({
		id: undefined,
		selection: null,
	}));
}

/** Takes the items `ids` out of the selection, such as deleted rows. An
 *  Undo then brings them back unselected. */
export function deselectItems(
	store: HighlightStore,
	ids: ReadonlyArray<string>,
): void {
	store.setState(({ selection }) => ({
		selection: selection && withoutItems(selection, ids),
	}));
}

/** Each item reads only its own flag, so a move renders two items again,
 *  not the whole list. */
export function useIsHighlighted(store: HighlightStore, id: string): boolean {
	return useStore(store, (state) => state.id === id);
}

/** The selected ids of `view`. A selection of another view reads as
 *  empty, and so does a list that takes no selection (`undefined`). */
export function useSelectedIds(
	store: HighlightStore,
	view: string | undefined,
): ReadonlySet<string> {
	return useStore(store, (state) =>
		view === undefined
			? NO_IDS
			: (selectionOf(state.selection, view)?.ids ?? NO_IDS),
	);
}

/** Whether the item `id` of `view` is selected. */
export function useIsSelected(
	store: HighlightStore,
	view: string | undefined,
	id: string,
): boolean {
	return useStore(
		store,
		(state) =>
			view !== undefined &&
			selectionOf(state.selection, view)?.ids.has(id) === true,
	);
}
