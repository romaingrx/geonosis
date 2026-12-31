import type { Client } from "@geonosis/api/client";
import type { ChangeDetails, Issue } from "@geonosis/logic/issues";
import { Text } from "@geonosis/ui/components/text";
import { textVariants } from "@geonosis/ui/lib/typography";
import { Section } from "@geonosis/ui/patterns/section";
import { ProseValue } from "@geonosis/ui/value";
import { useLingui } from "@lingui/react/macro";
import { GoalWords } from "../../goals/goal-words";
import { CoverList } from "./cover-list";
import { DecisionList } from "./decision-list";
import { MapChange } from "./map-change";
import { RunList } from "./run-list";

interface IssueChangeProps {
	client: Client;
	issue: Issue;
	change: ChangeDetails;
}

/** The sections of the change, in the order in which a person decides on it. */
export function IssueChange({ client, issue, change }: IssueChangeProps) {
	return (
		<>
			{change.goal ? (
				<GoalOfChange goal={change.goal} decisions={change.decisions} />
			) : null}
			<DecisionList
				client={client}
				issue={issue.number}
				decisions={change.decisions}
			/>
			<MapChange
				client={client}
				product={issue.product}
				planned={change.planned_map}
				proof={change.proof}
			/>
			<CoverList covers={change.covers} />
			<RunList runs={change.runs} />
		</>
	);
}

/** All its words while somebody is asked for a yes to them. */
function GoalOfChange({
	goal,
	decisions,
}: {
	goal: NonNullable<ChangeDetails["goal"]>;
	decisions: ChangeDetails["decisions"];
}) {
	const { t } = useLingui();
	const isAsked = decisions.some(
		({ subject, state }) => subject.kind === "goal" && state.kind === "open",
	);
	return (
		<>
			<Section title={t`Goal`} className="gap-1">
				<Text as="p">{goal.text.outcome}</Text>
				{isAsked ? null : (
					<ProseValue
						text={goal.text.why}
						className={textVariants({ tone: "muted", leading: "prose" })}
					/>
				)}
			</Section>
			{isAsked ? <GoalWords text={goal.text} /> : null}
		</>
	);
}
