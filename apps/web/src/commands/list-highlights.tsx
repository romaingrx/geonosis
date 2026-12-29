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

export function useListHighlight(scope: Scope<ListContexts>): HighlightCursor {
	const highlightOf = useContext(ListHighlightsContext);
	if (highlightOf === null) {
		throw new Error("useListHighlight needs <ListHighlights> above it.");
	}
	const cursor = useHighlightCursor(highlightOf(scope));
	const { container, focusHighlighted } = cursor;
	const router = useRouter();
	// oxlint-disable-next-line effects/no-direct-effect -- the focus lives outside React.
	useEffect(() => {
		if (container === null) return;
		const focusRow = () => {
			const isCovered = overlayStack.getState().layers.length > 0;
			if (!isCovered) focusHighlighted();
		};
		focusRow();
		// The router scrolls a new page to its top after this effect.
		return router.subscribe("onRendered", ({ pathChanged }) => {
			if (pathChanged) focusRow();
		});
		// oxlint-disable-next-line react-hooks/exhaustive-deps -- the focus moves once, when the list appears.
	}, [container]);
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
