import type { Decision, Run } from "@geonosis/logic/issues";
import { HeadingSection } from "@geonosis/ui/components/heading";
import { type ReactNode, useState } from "react";
import {
	isWritingOn,
	type IssueComments,
	RunTextWords,
} from "../../comments/embeds";
import { AnswerForm } from "../answers/answer-form";
import { useDrafts } from "../answers/drafts";
import { UnsentDrafts } from "../answers/unsent-drafts";
import { AskedParts } from "../code/asked-parts";
import { AskedRun } from "./asked-run";
import { FailedCheck } from "./failed-check";
import { OpenDecision } from "./open-decision";
import { useReplaced } from "./use-replaced";
import { Waiting } from "./waiting";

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

/** Core writes the same words for many issues, so nobody comments on them. */
const takesComments = ({ subject }: Decision) =>
	subject.kind === "question" && subject.asker.kind === "run";

export function OpenDecisions({
	issue,
	decisions,
	runs,
	goalChange,
	mapChange,
	comments,
}: OpenDecisionsProps) {
	const { draftOf, keep, drop } = useDrafts(issue);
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
	const canFold = open.length > 1;
	const isKept = chosen === null || (chosen !== undefined && isOpen(chosen));
	const unfolded = isKept ? chosen : open[0]?.decision.id;
	return (
		<>
			{open.length === 0 ? null : (
				<div className="flex flex-col rounded-lg border bg-card p-1">
					{open.map(({ decision, asked }) => {
						const source = { kind: "question", decision: decision.id } as const;
						const isUnfolded = !canFold || decision.id === unfolded;
						return (
							<OpenDecision
								key={decision.id}
								question={decision.question}
								words={
									takesComments(decision) ? (
										<RunTextWords
											comments={comments}
											source={source}
											text={decision.question}
											isMarkdown
											place="change"
										/>
									) : null
								}
								waiting={
									<Waiting
										subject={decision.subject}
										asked={asked}
										runs={runs}
									/>
								}
								hasDraft={
									draftOf(decision.id) !== null || isWritingOn(comments, source)
								}
								isOpen={isUnfolded}
								onOpenChange={
									canFold
										? (isNowOpen) => setChosen(isNowOpen ? decision.id : null)
										: undefined
								}
								onFocus={() => setChosen(decision.id)}
							>
								{decision.subject.kind === "failed_check" &&
								decision.subject.found !== null ? (
									<FailedCheck found={decision.subject.found} />
								) : null}
								<div className="px-3 pt-1 pb-2 empty:hidden sm:pl-7.5">
									<AskedParts issue={issue} decision={decision} />
									{decision.subject.kind === "goal" ? goalChange : null}
								</div>
								{decision.subject.kind === "map_change" ? (
									<div className="px-3 pt-1 pb-3 sm:pl-7.5">
										<HeadingSection>{mapChange}</HeadingSection>
									</div>
								) : null}
								{/* Two questions of one run would show its words, and one draft, twice. */}
								{isUnfolded ? (
									<AskedRun
										decision={decision}
										runs={runs}
										comments={comments}
									/>
								) : null}
								<div className="px-3 pt-1 pb-3 sm:pl-7.5">
									<AnswerForm
										issue={issue}
										decision={decision}
										draft={draftOf(decision.id)}
										comments={comments.all}
										isReplacement={isReplacement(decision)}
										onKeep={(words) => keep(decision, words)}
										onDrop={() => drop(decision.id)}
									/>
								</div>
							</OpenDecision>
						);
					})}
				</div>
			)}
			<UnsentDrafts issue={issue} decisions={decisions} />
		</>
	);
}
