import type { Scope } from "@geonosis/ui/commands";
import {
	createHighlightStore,
	type HighlightCursor,
	type HighlightStore,
	useHighlightCursor,
} from "@geonosis/ui/data-table";
import { overlayStack } from "@geonosis/ui/overlay-layer";
import { useRouter } from "@tanstack/react-router";
import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useEffectEvent,
	useState,
} from "react";
import type { ListContexts } from "./catalog";

type HighlightOf = (scope: Scope<ListContexts>) => HighlightStore;

const ListHighlightsContext = createContext<HighlightOf | null>(null);

/** Holds the highlights above the routes, so a list still has its own when a
 *  person comes back to it. */
export function ListHighlights({ children }: { children: ReactNode }) {
	const [highlightOf] = useState(createHighlights);
	return (
		<ListHighlightsContext.Provider value={highlightOf}>
			{children}
		</ListHighlightsContext.Provider>
	);
}

/** The highlight of a list. A person who comes back from the page of the
 *  highlighted row finds the focus on that row. */
export function useListHighlight(
	scope: Scope<ListContexts>,
	pageOf: (id: string) => string | undefined,
): HighlightCursor {
	const highlightOf = useContext(ListHighlightsContext);
	if (highlightOf === null) {
		throw new Error("useListHighlight needs <ListHighlights> above it.");
	}
	const cursor = useHighlightCursor(highlightOf(scope));
	const router = useRouter();
	const comeBack = useEffectEvent((from: string) => {
		const { id } = cursor.store.getState();
		const page = id === undefined ? undefined : pageOf(id);
		const isCovered = overlayStack.getState().layers.length > 0;
		if (page === undefined || isCovered) return;
		if (`${from}/`.startsWith(`${page}/`)) cursor.focusHighlighted();
	});
	// oxlint-disable-next-line effects/no-direct-effect -- the focus lives outside React.
	useEffect(
		// The router scrolls a new page to its top before it says so.
		() =>
			router.subscribe("onRendered", ({ fromLocation, pathChanged }) => {
				if (fromLocation && pathChanged) comeBack(fromLocation.pathname);
			}),
		[router],
	);
	return cursor;
}

function createHighlights(): HighlightOf {
	const stores = new Map<string, HighlightStore>();
	return ({ id }) => {
		const store = stores.get(id) ?? createHighlightStore();
		stores.set(id, store);
		return store;
	};
}
