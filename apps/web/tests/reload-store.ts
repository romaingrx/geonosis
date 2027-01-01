import { resetToInitialState } from "@geonosis/ui/testing";
import type { StoreApi } from "zustand";

type SavedStore<T> = StoreApi<T> & {
	persist: {
		getOptions: () => { name?: string };
		rehydrate: () => Promise<void> | void;
	};
};

/** Starts `store` again from what the browser saved, as a reload does. */
export async function reloadStore<T>(store: SavedStore<T>): Promise<void> {
	const { name } = store.persist.getOptions();
	if (name === undefined) throw new Error("The store has no name.");
	const saved = localStorage.getItem(name);
	resetToInitialState(store);
	if (saved === null) localStorage.removeItem(name);
	else localStorage.setItem(name, saved);
	await store.persist.rehydrate();
}
