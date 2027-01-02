import type { Goal } from "@geonosis/logic/goals";
import {
	PropertyGroup,
	PropertyRow,
} from "@geonosis/ui/patterns/property-group";
import { useLingui } from "@lingui/react/macro";
import { HORIZONS } from "./horizons";

export function GoalProperties({ goal }: { goal: Goal }) {
	const { t, i18n } = useLingui();
	return (
		<PropertyGroup title={t`Roadmap`}>
			<PropertyRow>{i18n._(HORIZONS[goal.text.horizon])}</PropertyRow>
		</PropertyGroup>
	);
}
