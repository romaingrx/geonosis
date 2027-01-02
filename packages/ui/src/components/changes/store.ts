import { createStore } from "zustand/vanilla";

interface ChangesState {
	/** The elements of each change. One change can take and add words. */
	places: ReadonlyMap<string, readonly HTMLElement[]>;
	/** The change that the reader went to. */
	current: string | null;
}

const isBefore = (one: Node, other: Node) =>
	(one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

/** In the order of the page, because its texts load in any order. */
function inOrder({ places }: ChangesState): string[] {
	return [...places]
		.toSorted(([, [one]], [, [other]]) =>
			one && other && isBefore(one, other) ? -1 : 1,
		)
		.map(([id]) => id);
}

export function createChanges() {
	const store = createStore<ChangesState>(() => ({
		places: new Map(),
		current: null,
	}));

	const goTo = (id: string | undefined) => {
		if (id === undefined) return;
		store.setState({ current: id });
		store.getState().places.get(id)?.[0]?.scrollIntoView({ block: "center" });
	};

	const showFirst = () => {
		const state = store.getState();
		if (state.current === null) goTo(inOrder(state)[0]);
	};

	const place = (id: string, elements: readonly HTMLElement[]) => {
		const places = new Map(store.getState().places);
		if (elements.length === 0) places.delete(id);
		else places.set(id, elements);
		store.setState({ places });
	};

	return {
		store,
		add(id: string, element: HTMLElement): () => void {
			const of = () => store.getState().places.get(id) ?? [];
			place(id, [...of(), element]);
			// The other changes of this text are on the page by then.
			queueMicrotask(showFirst);
			return () =>
				place(
					id,
					of().filter((one) => one !== element),
				);
		},
		/** Goes on at the other end after the last one. */
		step: (by: 1 | -1) => {
			const state = store.getState();
			const ids = inOrder(state);
			const at = state.current === null ? -1 : ids.indexOf(state.current);
			goTo(ids.at((at + by) % ids.length));
		},
	};
}

export type ChangesStore = ReturnType<typeof createChanges>;

/** From 1, or 0 before the first change is there. */
export const positionOf = (state: ChangesState): number =>
	state.current === null ? 0 : inOrder(state).indexOf(state.current) + 1;
