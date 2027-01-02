import { createContext, type ReactNode, use, useState } from "react";
import { useStore } from "zustand";
import { type ChangesStore, createChanges } from "./store";

export const ChangesContext = createContext<ChangesStore | null>(null);

/** Counts the changes in the texts that it holds, and shows the first one. */
export function Changes({ children }: { children: ReactNode }) {
	const [changes] = useState(createChanges);
	return <ChangesContext value={changes}>{children}</ChangesContext>;
}

export function useChanges() {
	const changes = use(ChangesContext);
	if (changes === null) throw new Error("useChanges needs a <Changes>");
	return {
		count: useStore(changes.store, ({ ids }) => ids.length),
		/** From 1, or 0 when there is no change. */
		position: useStore(changes.store, ({ ids, current }) =>
			current === undefined ? 0 : ids.indexOf(current) + 1,
		),
		step: changes.step,
	};
}
