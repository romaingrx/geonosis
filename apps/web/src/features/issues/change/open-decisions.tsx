import type { Client } from "@geonosis/api/client";
import type { Decision } from "@geonosis/logic/issues";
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
	const open = decisions.flatMap((decision) =>
		decision.state.kind === "open"
			? [{ decision, asked: decision.state.asked }]
			: [],
	);
	const isOpen = (id: string) =>
		open.some(({ decision }) => decision.id === id);
	const unsent = drafts.filter(({ id }) => !isOpen(id));
	if (open.length === 0 && unsent.length === 0) return null;
	return (
		<div className="flex flex-col gap-4">
			{open.map(({ decision, asked }, index) => (
				<OpenDecision
					key={decision.id}
					client={client}
					issue={issue}
					decision={decision}
					asked={asked}
					isMain={index === 0}
					draft={drafts.find(({ id }) => id === decision.id)?.reason ?? null}
					onDraft={(reason) => write(decision, reason)}
				/>
			))}
			<output className="flex flex-col gap-3 empty:hidden">
				{unsent.map((draft) => (
					<UnsentDraft key={draft.id} draft={draft} />
				))}
			</output>
		</div>
	);
}
