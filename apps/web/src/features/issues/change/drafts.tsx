import type { Decision } from "@geonosis/logic/issues";
import { useBlocker } from "@tanstack/react-router";
import { createContext, type ReactNode, use, useState } from "react";

export interface Draft extends Pick<Decision, "id" | "question"> {
	issue: number;
	/** Null when a yes without a reason was not saved. */
	reason: string | null;
}

type Drafts = ReadonlyArray<Draft>;

const DraftsContext = createContext<
	[Drafts, (change: (all: Drafts) => Drafts) => void] | null
>(null);

/** Unsent answers, which outlive a question that changes and the way to
 *  another page. Only closing the app loses them, so it asks first. */
export function DraftsProvider({ children }: { children: ReactNode }) {
	const drafts = useState<Drafts>([]);
	const [all] = drafts;
	useBlocker({
		shouldBlockFn: () => false,
		enableBeforeUnload: () => all.length > 0,
	});
	return <DraftsContext value={drafts}>{children}</DraftsContext>;
}

export function useDrafts(issue: number) {
	const context = use(DraftsContext);
	if (context === null) throw new Error("useDrafts needs a DraftsProvider.");
	const [all, setAll] = context;
	const drafts = all.filter((draft) => draft.issue === issue);
	return {
		drafts,
		/** The reason that was typed for this question. */
		draftOf: (id: string) =>
			drafts.find((draft) => draft.id === id)?.reason ?? null,
		keep: ({ id, question }: Decision, reason: string | null) =>
			setAll((saved) => [
				...without(saved, id),
				{ id, question, issue, reason },
			]),
		drop: (id: string) => setAll((saved) => without(saved, id)),
	};
}

const without = (drafts: Drafts, id: string): Drafts =>
	drafts.filter((draft) => draft.id !== id);
