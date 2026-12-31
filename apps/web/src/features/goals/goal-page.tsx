import type { Client } from "@geonosis/api/client";
import type { Goal } from "@geonosis/logic/goals";
import { PropertyChip, PropertyChips } from "@geonosis/ui/components/property";
import { DetailBody, DetailLayout } from "@geonosis/ui/patterns/detail-layout";
import { TruncatedText } from "@geonosis/ui/value";
import { useLingui } from "@lingui/react/macro";
import { GoalHeader } from "./goal-header";
import { GoalWords } from "./goal-words";
import { HORIZONS } from "./horizons";

interface GoalPageProps {
	client: Client;
	goal: Goal;
}

export function GoalPage({ client, goal }: GoalPageProps) {
	const { t, i18n } = useLingui();
	return (
		<DetailBody
			header={<GoalHeader client={client} goal={goal} />}
			properties={
				<PropertyChips>
					<PropertyChip label={t`Product`}>
						<TruncatedText text={goal.product} />
					</PropertyChip>
					<PropertyChip label={t`Owner`}>
						<TruncatedText text={goal.owner} />
					</PropertyChip>
					<PropertyChip label={t`Roadmap`}>
						{i18n._(HORIZONS[goal.text.horizon])}
					</PropertyChip>
				</PropertyChips>
			}
		>
			<DetailLayout>
				<GoalWords text={goal.text} />
			</DetailLayout>
		</DetailBody>
	);
}
