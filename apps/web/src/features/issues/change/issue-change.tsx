import type { Client } from "@geonosis/api/client";
import type { ChangeDetails, Issue } from "@geonosis/logic/issues";
import { InlineMarkdown, MarkdownView } from "@geonosis/ui/components/markdown";
import { textVariants } from "@geonosis/ui/lib/typography";
import { Section } from "@geonosis/ui/patterns/section";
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
	const isMapAsked = decisions.some(
		({ subject, state }) =>
			subject.kind === "map_change" && state.kind === "open",
	);
	const mapChange = (
		<MapChange
			client={client}
			product={issue.product}
			planned={change.planned_map}
			proof={change.proof}
			size={isMapAsked ? "group" : "section"}
		/>
	);
	return (
		<>
			<OpenDecisions
				client={client}
				issue={issue.number}
				decisions={decisions}
				runs={change.runs}
				mapChange={mapChange}
			/>
			<div className="flex flex-col gap-5 empty:hidden">
				{goal ? (
					<Section
						title={<InlineMarkdown source={goal.text.outcome} />}
						className="gap-1.5"
					>
						{isGoalAsked ? (
							<GoalWords text={goal.text} />
						) : (
							<MarkdownView
								source={goal.text.why}
								className={textVariants({ tone: "muted" })}
							/>
						)}
					</Section>
				) : null}
				<AnsweredDecisions decisions={decisions} />
			</div>
			<CoverList covers={change.covers} />
			{isMapAsked ? null : mapChange}
			<RunList runs={change.runs} />
		</>
	);
}
