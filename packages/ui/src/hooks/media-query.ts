import { useSyncExternalStore } from "react";

/** A hook that says whether the window matches `media`. */
export function mediaQueryHook(media: string): () => boolean {
	const listeners = new Set<() => void>();
	let query: MediaQueryList | null = null;

	// The browser runs the microtasks between two `change` listeners, and React
	// renders a store update in a microtask. One listener per component would let
	// a popup content render as a phone sheet under a root that still renders a
	// popover, and Base UI throws. One listener tells every component at once.
	const notify = () => {
		for (const listener of listeners) listener();
	};
	const subscribe = (callback: () => void) => {
		if (query === null) {
			query = window.matchMedia(media);
			query.addEventListener("change", notify);
		}
		listeners.add(callback);
		return () => {
			listeners.delete(callback);
			if (listeners.size === 0) {
				query?.removeEventListener("change", notify);
				query = null;
			}
		};
	};
	const getSnapshot = () => window.matchMedia(media).matches;
	return () => useSyncExternalStore(subscribe, getSnapshot, () => false);
}
