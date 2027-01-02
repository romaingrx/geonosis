import { createStore } from "zustand/vanilla";

interface ChangesState {
	/** In the order of the page. */
	ids: readonly string[];
	current: string | undefined;
}

const isBefore = (one: Node, other: Node) =>
	(one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

export function createChanges() {
	const store = createStore<ChangesState>(() => ({
		ids: [],
		current: undefined,
	}));
	/** The elements of each change. One change can take and add words. */
	const places = new Map<string, readonly HTMLElement[]>();
	/** The change that the reader went to. Before that, it is the first one. */
	let chosen: string | undefined;
	let isWaiting = false;

	const show = (current: string | undefined) => {
		if (current === store.getState().current) return;
		store.setState({ current });
		if (current === undefined) return;
		places.get(current)?.[0]?.scrollIntoView({ block: "center" });
	};

	const count = () => {
		isWaiting = false;
		const ids = [...places]
			.toSorted(([, [one]], [, [other]]) =>
				one && other && isBefore(one, other) ? -1 : 1,
			)
			.map(([id]) => id);
		store.setState({ ids });
		if (chosen !== undefined && !places.has(chosen)) chosen = undefined;
		show(chosen ?? ids[0]);
	};

	/** The texts of a page load in any order, and each puts many elements on it. */
	const countSoon = () => {
		if (isWaiting) return;
		isWaiting = true;
		queueMicrotask(count);
	};

	const place = (id: string, elements: readonly HTMLElement[]) => {
		if (elements.length === 0) places.delete(id);
		else places.set(id, elements);
		countSoon();
	};

	return {
		store,
		add(id: string, element: HTMLElement): () => void {
			const of = () => places.get(id) ?? [];
			place(id, [...of(), element]);
			return () =>
				place(
					id,
					of().filter((one) => one !== element),
				);
		},
		/** Goes on at the other end after the last one. */
		step: (by: 1 | -1) => {
			const { ids, current } = store.getState();
			if (current === undefined) return;
			chosen = ids.at((ids.indexOf(current) + by) % ids.length);
			show(chosen);
		},
	};
}

export type ChangesStore = ReturnType<typeof createChanges>;
