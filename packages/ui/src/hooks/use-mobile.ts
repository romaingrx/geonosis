import { useSyncExternalStore } from "react";

/** The first viewport width that is not a phone. */
export const MOBILE_BREAKPOINT = 768;
const MOBILE_QUERY = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`;

const listeners = new Set<() => void>();
let query: MediaQueryList | null = null;

// The browser runs the microtasks between two `change` listeners, and React
// renders a store update in a microtask. One listener per component would let
// a popup content render as a phone sheet under a root that still renders a
// popover, and Base UI throws. One listener tells every component at once.
function notify() {
	for (const listener of listeners) listener();
}

function subscribe(callback: () => void) {
	if (query === null) {
		query = window.matchMedia(MOBILE_QUERY);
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
}

function getSnapshot() {
	return window.matchMedia(MOBILE_QUERY).matches;
}

function getServerSnapshot() {
	return false;
}

/**
 * Returns `true` when the viewport matches a mobile breakpoint
 * (`max-width: 767px`).
 *
 * Uses `useSyncExternalStore` to subscribe to `matchMedia` — tear-free
 * reads, no `useEffect`.
 */
export function useIsMobile(): boolean {
	return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
