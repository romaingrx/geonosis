import type { Goal } from "@geonosis/logic/goals";
import {
	PropertyGroup,
	PropertyRow,
} from "@geonosis/ui/patterns/property-group";
import { useLingui } from "@lingui/react/macro";
import { WaitingError } from "../../components/waiting-error";
import { GoalQuestions } from "./goal-questions";
import { HORIZONS } from "./horizons";

export function GoalProperties({ goal }: { goal: Goal }) {
	const { t, i18n } = useLingui();
	return (
		<div className="flex flex-col gap-6">
			<WaitingError />
			<GoalQuestions goal={goal.number} />
			<PropertyGroup title={t`Roadmap`}>
				<PropertyRow>{i18n._(HORIZONS[goal.text.horizon])}</PropertyRow>
			</PropertyGroup>
		</div>
	);
}
