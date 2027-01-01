import type { Decision } from "@geonosis/logic/issues";
import { useBlocker } from "@tanstack/react-router";
import { create } from "zustand";

export interface Draft extends Pick<Decision, "id" | "question"> {
	issue: number;
	/** Null when a yes without a reason was not saved. */
	reason: string | null;
}

interface DraftsState {
	drafts: ReadonlyArray<Draft>;
	keep: (draft: Draft) => void;
	drop: (id: Draft["id"]) => void;
	clear: () => void;
}

/** Unsent answers, which outlive a question that changes and the way to
 *  another page. */
export const useDraftsStore = create<DraftsState>()((set) => ({
	drafts: [],
	keep: (draft) =>
		set(({ drafts }) => ({ drafts: [...without(drafts, draft.id), draft] })),
	drop: (id) => set(({ drafts }) => ({ drafts: without(drafts, id) })),
	clear: () => set({ drafts: [] }),
}));

const without = (drafts: DraftsState["drafts"], id: Draft["id"]) =>
	drafts.filter((draft) => draft.id !== id);

/** Closing the app loses drafts, so it asks first. */
export function useDraftsGuard(): void {
	useBlocker({
		shouldBlockFn: () => false,
		enableBeforeUnload: () => useDraftsStore.getState().drafts.length > 0,
	});
}

export function useDrafts(issue: number) {
	const { drafts: all, keep, drop } = useDraftsStore();
	const drafts = all.filter((draft) => draft.issue === issue);
	return {
		drafts,
		/** The reason that was typed for this question. */
		draftOf: (id: Draft["id"]) =>
			drafts.find((draft) => draft.id === id)?.reason ?? null,
		keep: ({ id, question }: Decision, reason: string | null) =>
			keep({ id, question, issue, reason }),
		drop,
	};
}
