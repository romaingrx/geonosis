import type { Goal } from "@geonosis/logic/goals";
import { VersionsList } from "../documents/embeds";
import { GoalVersionLink } from "./goal-version-link";

export function GoalVersions({ goal: { number, document } }: { goal: Goal }) {
	return (
		<VersionsList
			document={document}
			renderLink={(version, label) => (
				<GoalVersionLink goal={number} version={version}>
					{label}
				</GoalVersionLink>
			)}
		/>
	);
}
