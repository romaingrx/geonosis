import type { Version } from "@geonosis/logic/documents";
import type { Goal } from "@geonosis/logic/goals";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { DetailBody } from "@geonosis/ui/patterns/detail-layout";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { CompareWith, VersionHeader } from "../documents/embeds";
import { GoalComparison } from "./goal-comparison";
import { GoalProperties } from "./goal-properties";
import { GoalVersions } from "./goal-versions";
import { GoalWords } from "./goal-words";

interface GoalVersionPageProps {
	goal: Goal;
	version: Version;
	other: Version | undefined;
}

/** One version, or what changed between it and another one. */
export function GoalVersionPage({
	goal,
	version,
	other,
}: GoalVersionPageProps) {
	const navigate = useNavigate();
	const { number } = version.info;
	const text = version.content.content;
	const toGoal = (search: { restore?: number }) =>
		void navigate({
			to: "/goals/$number",
			params: { number: goal.number },
			search,
		});
	return (
		<DetailBody
			header={
				<VersionHeader
					title={<InlineMarkdown source={text.outcome} />}
					version={version.info}
					isNewest={number === goal.edit}
					onBack={() => toGoal({})}
					onRestore={() => toGoal({ restore: number })}
				/>
			}
			properties={<GoalProperties goal={goal} horizon={text.horizon} />}
			reference={<GoalVersions goal={goal} />}
		>
			<CompareWith
				document={goal.document}
				number={number}
				value={other?.info.number}
				onChange={(since) =>
					void navigate({
						to: "/goals/$number/versions/$version",
						params: { number: goal.number, version: number },
						search: { since },
					})
				}
			/>
			{other === undefined ? (
				<GoalWords text={text} />
			) : (
				<Compared versions={[version, other]} />
			)}
		</DetailBody>
	);
}

function Compared({ versions }: { versions: [Version, Version] }) {
	const { t } = useLingui();
	const [before, after] = versions.toSorted(
		(a, b) => a.info.number - b.info.number,
	);
	if (before === undefined || after === undefined) return null;
	return (
		<Section
			title={t`What changed from version ${before.info.number} to version ${after.info.number}`}
		>
			<GoalComparison
				before={before.content.content}
				after={after.content.content}
			/>
		</Section>
	);
}
