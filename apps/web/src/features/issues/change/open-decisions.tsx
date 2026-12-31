import type { Client } from "@geonosis/api/client";
import type { Decision } from "@geonosis/logic/issues";
import { useState } from "react";
import { OpenDecision } from "./open-decision";
import { UnsentDraft } from "./unsent-draft";
import { useDrafts } from "./use-drafts";

interface OpenDecisionsProps {
	client: Client;
	issue: number;
	decisions: ReadonlyArray<Decision>;
}

export function OpenDecisions({
	client,
	issue,
	decisions,
}: OpenDecisionsProps) {
	const { drafts, write } = useDrafts();
	/** Null when the person folded all of them. */
	const [chosen, setChosen] = useState<string | null>();
	const open = decisions.flatMap((decision) =>
		decision.state.kind === "open"
			? [{ decision, asked: decision.state.asked }]
			: [],
	);
	const isOpen = (id: string) =>
		open.some(({ decision }) => decision.id === id);
	const unsent = drafts.filter(({ id }) => !isOpen(id));
	if (open.length === 0 && unsent.length === 0) return null;
	const canFold = open.length > 1;
	const isGone = chosen === undefined || (chosen !== null && !isOpen(chosen));
	const unfolded = isGone ? open[0]?.decision.id : chosen;
	return (
		<div className="flex flex-col gap-4">
			{open.length === 0 ? null : (
				<section className="flex flex-col rounded-lg border bg-card p-1">
					{open.map(({ decision, asked }) => (
						<OpenDecision
							key={decision.id}
							client={client}
							issue={issue}
							decision={decision}
							asked={asked}
							draft={
								drafts.find(({ id }) => id === decision.id)?.reason ?? null
							}
							onDraft={(reason) => write(decision, reason)}
							isOpen={!canFold || decision.id === unfolded}
							onOpenChange={
								canFold
									? (isUnfolded) => setChosen(isUnfolded ? decision.id : null)
									: undefined
							}
							onFocus={() => setChosen(decision.id)}
						/>
					))}
				</section>
			)}
			<output className="flex flex-col gap-3 empty:hidden">
				{unsent.map((draft) => (
					<UnsentDraft key={draft.id} draft={draft} />
				))}
			</output>
		</div>
	);
}
