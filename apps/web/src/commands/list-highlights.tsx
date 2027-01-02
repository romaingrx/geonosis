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
	useMemo,
	useState,
} from "react";
import type { ListContexts } from "./catalog";

type HighlightOf = (scope: Scope<ListContexts>) => HighlightStore;

interface Highlights {
	highlightOf: HighlightOf;
	/** The page that the person came from, until a list has seen it. */
	from: string | undefined;
	setFrom: (from: string | undefined) => void;
}

const ListHighlightsContext = createContext<Highlights | null>(null);

/** Holds the highlights above the routes, so a list still has its own when a
 *  person comes back to it. */
export function ListHighlights({ children }: { children: ReactNode }) {
	const [highlightOf] = useState(createHighlights);
	const [from, setFrom] = useState<string>();
	const router = useRouter();
	// oxlint-disable-next-line effects/no-direct-effect -- the router tells about its pages outside React.
	useEffect(() => {
		const stop = [
			router.subscribe("onBeforeLoad", ({ pathChanged }) => {
				if (pathChanged) setFrom(undefined);
			}),
			// The router scrolls a new page to its top before it says so.
			router.subscribe("onRendered", ({ fromLocation, pathChanged }) => {
				if (pathChanged) setFrom(fromLocation?.pathname);
			}),
		];
		return () => {
			for (const one of stop) one();
		};
	}, [router]);
	const highlights = useMemo(
		() => ({ highlightOf, from, setFrom }),
		[highlightOf, from],
	);
	return (
		<ListHighlightsContext.Provider value={highlights}>
			{children}
		</ListHighlightsContext.Provider>
	);
}

/** The highlight of a list. A person who comes back from the page of the
 *  highlighted row finds the focus on that row, also in a list that loads late. */
export function useListHighlight(
	scope: Scope<ListContexts>,
	pageOf: (id: string) => string | undefined,
): HighlightCursor {
	const highlights = useContext(ListHighlightsContext);
	if (highlights === null) {
		throw new Error("useListHighlight needs <ListHighlights> above it.");
	}
	const { highlightOf, from, setFrom } = highlights;
	const cursor = useHighlightCursor(highlightOf(scope));
	const comeBack = useEffectEvent(() => {
		if (from === undefined) return;
		setFrom(undefined);
		const { id } = cursor.store.getState();
		const page = id === undefined ? undefined : pageOf(id);
		const isCovered = overlayStack.getState().layers.length > 0;
		if (page === undefined || isCovered) return;
		if (`${from}/`.startsWith(`${page}/`)) cursor.focusHighlighted();
	});
	const { container } = cursor;
	// oxlint-disable-next-line effects/no-direct-effect -- the focus lives outside React.
	useEffect(() => {
		if (container !== null) comeBack();
	}, [container, from]);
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
