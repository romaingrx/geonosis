import type { ReadVersions } from "@geonosis/logic/documents";
import type { Goal } from "@geonosis/logic/goals";
import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { VersionWindow } from "../documents/embeds";
import { GoalChanges } from "./goal-changes";
import { GoalVersions } from "./goal-versions";

interface GoalVersionWindowProps extends ReadVersions<"goal"> {
	goal: Goal;
}

export function GoalVersionWindow({
	goal,
	version,
	before,
}: GoalVersionWindowProps) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const { number } = version.info;
	const toGoal = (search: { restore?: number }) =>
		void navigate({
			to: "/goals/$number",
			params: { number: goal.number },
			search,
		});
	return (
		<VersionWindow
			title={t`History of goal ${goal.number}`}
			version={version}
			before={before}
			newest={goal.edit}
			list={<GoalVersions goal={goal} selected={number} />}
			onClose={() => toGoal({})}
			onRestore={() => toGoal({ restore: number })}
			renderWords={(text) => <GoalChanges before={text} after={text} />}
			renderChanges={(old, text) => <GoalChanges before={old} after={text} />}
		/>
	);
}
