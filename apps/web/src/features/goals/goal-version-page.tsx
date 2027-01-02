import type { ReadVersions } from "@geonosis/logic/documents";
import type { Goal } from "@geonosis/logic/goals";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { useNavigate } from "@tanstack/react-router";
import { VersionHeader, VersionPage } from "../documents/embeds";
import { GoalComparison } from "./goal-comparison";
import { GoalProperties } from "./goal-properties";
import { GoalVersions } from "./goal-versions";
import { GoalWords } from "./goal-words";

interface GoalVersionPageProps extends ReadVersions<"goal"> {
	goal: Goal;
}

export function GoalVersionPage({
	goal,
	version,
	other,
}: GoalVersionPageProps) {
	const navigate = useNavigate();
	const { number } = version.info;
	const { outcome, horizon } = version.content.content;
	const toGoal = (search: { restore?: number }) =>
		void navigate({
			to: "/goals/$number",
			params: { number: goal.number },
			search,
		});
	return (
		<VersionPage
			document={goal.document}
			version={version}
			other={other}
			header={
				<VersionHeader
					title={<InlineMarkdown source={outcome} />}
					version={version.info}
					isNewest={number === goal.edit}
					onBack={() => toGoal({})}
					onRestore={() => toGoal({ restore: number })}
				/>
			}
			properties={<GoalProperties goal={goal} horizon={horizon} />}
			reference={<GoalVersions goal={goal} />}
			onCompare={(since) =>
				void navigate({
					to: "/goals/$number/versions/$version",
					params: { number: goal.number, version: number },
					search: { since },
				})
			}
			renderWords={(text) => <GoalWords text={text} />}
			renderComparison={(before, after) => (
				<GoalComparison before={before} after={after} />
			)}
		/>
	);
}
