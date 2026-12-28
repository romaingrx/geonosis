import type { StoreApi } from "zustand";
import { paletteStore } from "../commands/palette-store";
import { commandStore } from "../commands/store";
import { overlayStack } from "../ui/overlay-layer";

/** Gives `store` the state of its creator, before any hydration. */
export function resetToInitialState<T>(store: StoreApi<T>): void {
	store.setState(store.getInitialState(), true);
}

/**
 * Resets the module stores of `@geonosis/ui`. The files of a worker share the
 * modules, so a palette that one test leaves open opens in the next file.
 * The setup file of a suite calls it after each test.
 */
export function resetUiModuleStores(): void {
	resetToInitialState(paletteStore);
	resetToInitialState(commandStore);
	resetToInitialState(overlayStack);
}
