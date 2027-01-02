import type { Decision, Run } from "@geonosis/logic/issues";
import { HeadingSection } from "@geonosis/ui/components/heading";
import { type ReactNode, useState } from "react";
import type { IssueComments } from "../../comments/embeds";
import { AnswerForm } from "./answer-form";
import { AskedRun } from "./asked-run";
import { CodeLinks } from "./code-links";
import { FailedCheck } from "./failed-check";
import { OpenDecision } from "./open-decision";
import { UnsentDraft } from "./unsent-draft";
import { useDrafts } from "./use-drafts";
import { useReplaced } from "./use-replaced";

interface OpenDecisionsProps {
	issue: number;
	decisions: ReadonlyArray<Decision>;
	runs: ReadonlyArray<Run>;
	/** What changed since the last yes to the goal. */
	goalChange: ReactNode;
	/** What a yes to the change of the map allows. */
	mapChange: ReactNode;
	comments: IssueComments;
}

export function OpenDecisions({
	issue,
	decisions,
	runs,
	goalChange,
	mapChange,
	comments,
}: OpenDecisionsProps) {
	const { drafts, keep, drop } = useDrafts();
	const isReplacement = useReplaced(decisions);
	/** Undefined until the person chooses, null when they folded all. */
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
	const isKept = chosen === null || (chosen !== undefined && isOpen(chosen));
	const unfolded = isKept ? chosen : open[0]?.decision.id;
	const draftOf = (id: string) =>
		drafts.find((draft) => draft.id === id)?.reason ?? null;
	return (
		<div className="flex flex-col gap-4">
			{open.length === 0 ? null : (
				<div className="flex flex-col rounded-lg border bg-card p-1">
					{open.map(({ decision, asked }) => (
						<OpenDecision
							key={decision.id}
							question={decision.question}
							asked={asked}
							hasDraft={draftOf(decision.id) !== null}
							isOpen={!canFold || decision.id === unfolded}
							onOpenChange={
								canFold
									? (isUnfolded) => setChosen(isUnfolded ? decision.id : null)
									: undefined
							}
							onFocus={() => setChosen(decision.id)}
						>
							{decision.subject.kind === "failed_check" &&
							decision.subject.found !== null ? (
								<FailedCheck found={decision.subject.found} />
							) : null}
							<div className="px-3 pt-1 pb-2 empty:hidden sm:pl-7.5">
								<CodeLinks subject={decision.subject} />
								{decision.subject.kind === "goal" ? goalChange : null}
							</div>
							{decision.subject.kind === "map_change" ? (
								<div className="px-3 pt-1 pb-3 sm:pl-7.5">
									<HeadingSection>{mapChange}</HeadingSection>
								</div>
							) : null}
							<AskedRun decision={decision} runs={runs} comments={comments} />
							<AnswerForm
								issue={issue}
								decision={decision}
								draft={draftOf(decision.id)}
								openComments={
									comments.all.filter((one) => !one.resolved).length
								}
								isReplacement={isReplacement(decision)}
								onKeep={(reason) => keep(decision, reason)}
								onDrop={() => drop(decision)}
							/>
						</OpenDecision>
					))}
				</div>
			)}
			<output className="flex flex-col gap-3 empty:hidden">
				{unsent.map((draft) => (
					<UnsentDraft key={draft.id} draft={draft} />
				))}
			</output>
		</div>
	);
}
