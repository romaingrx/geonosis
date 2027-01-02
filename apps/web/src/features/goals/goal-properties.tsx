import type { Goal } from "@geonosis/logic/goals";
import { PropertyChip, PropertyChips } from "@geonosis/ui/components/property";
import { TruncatedText } from "@geonosis/ui/value";
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { HORIZONS } from "./horizons";

interface GoalPropertiesProps {
	goal: Goal;
	/** The place on the roadmap, without it while a field shows it. */
	horizon?: Goal["text"]["horizon"];
}

export function GoalProperties({
	goal,
	horizon,
}: GoalPropertiesProps): ReactNode {
	const { t, i18n } = useLingui();
	return (
		<PropertyChips>
			<PropertyChip label={t`Product`}>
				<TruncatedText text={goal.product} />
			</PropertyChip>
			<PropertyChip label={t`Owner`}>
				<TruncatedText text={goal.owner} />
			</PropertyChip>
			{horizon === undefined ? null : (
				<PropertyChip label={t`Roadmap`}>
					{i18n._(HORIZONS[horizon])}
				</PropertyChip>
			)}
		</PropertyChips>
	);
}
