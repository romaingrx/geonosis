import type { Client } from "@geonosis/api/client";
import type { ChangeDetails, Issue } from "@geonosis/logic/issues";
import { Text } from "@geonosis/ui/components/text";
import { textVariants } from "@geonosis/ui/lib/typography";
import { ProseValue } from "@geonosis/ui/value";
import { GoalWords } from "../../goals/goal-words";
import { AnsweredDecisions } from "./answered-decisions";
import { CoverList } from "./cover-list";
import { MapChange } from "./map-change";
import { OpenDecisions } from "./open-decisions";
import { RunList } from "./run-list";

interface IssueChangeProps {
	client: Client;
	issue: Issue;
	change: ChangeDetails;
}

export function IssueChange({ client, issue, change }: IssueChangeProps) {
	const { goal, decisions } = change;
	const isGoalAsked = decisions.some(
		({ subject, state }) => subject.kind === "goal" && state.kind === "open",
	);
	return (
		<>
			<OpenDecisions
				client={client}
				issue={issue.number}
				decisions={decisions}
			/>
			<div className="flex flex-col gap-5 empty:hidden">
				{goal ? (
					<div className="flex flex-col gap-1.5">
						<Text as="p" size="title" weight="medium">
							{goal.text.outcome}
						</Text>
						{isGoalAsked ? (
							<GoalWords text={goal.text} />
						) : (
							<ProseValue
								text={goal.text.why}
								className={textVariants({ tone: "muted", leading: "prose" })}
							/>
						)}
					</div>
				) : null}
				<AnsweredDecisions decisions={decisions} />
			</div>
			{goal && isGoalAsked ? null : <CoverList covers={change.covers} />}
			<MapChange
				client={client}
				product={issue.product}
				planned={change.planned_map}
				proof={change.proof}
			/>
			<RunList runs={change.runs} />
		</>
	);
}
