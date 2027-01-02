import { createContext, type ReactNode, use, useState } from "react";
import { useStore } from "zustand";
import { type ChangesStore, createChanges, positionOf } from "./store";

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
		count: useStore(changes.store, ({ places }) => places.size),
		position: useStore(changes.store, positionOf),
		step: changes.step,
	};
}
