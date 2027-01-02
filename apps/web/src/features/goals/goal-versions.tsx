import type { Goal } from "@geonosis/logic/goals";
import { VersionsList } from "../documents/embeds";
import { GoalVersionLink } from "./goal-version-link";

interface GoalVersionsProps {
	goal: Goal;
	/** The number of the version that a window shows. */
	selected?: number;
}

export function GoalVersions({
	goal: { number, document },
	selected,
}: GoalVersionsProps) {
	return (
		<VersionsList
			document={document}
			selected={selected}
			renderLink={(version, label) => (
				<GoalVersionLink goal={number} version={version}>
					{label}
				</GoalVersionLink>
			)}
		/>
	);
}
