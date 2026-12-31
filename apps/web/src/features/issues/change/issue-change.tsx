import type { Client } from "@geonosis/api/client";
import type { ChangeDetails, Issue } from "@geonosis/logic/issues";
import { Text } from "@geonosis/ui/components/text";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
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
			{change.goal ? <GoalWords goal={change.goal} /> : null}
			<DecisionList decisions={change.decisions} />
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

function GoalWords({ goal }: { goal: NonNullable<ChangeDetails["goal"]> }) {
	const { t } = useLingui();
	return (
		<Section title={t`Goal`} className="gap-1">
			<Text as="p">{goal.outcome}</Text>
			<Text as="p" tone="muted">
				{goal.why}
			</Text>
		</Section>
	);
}
