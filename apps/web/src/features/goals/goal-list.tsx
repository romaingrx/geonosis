import { type GoalSummary, horizons } from "@geonosis/logic/goals";
import {
	InlineMarkdown,
	inlineMarkdownText,
} from "@geonosis/ui/components/markdown";
import type { EntityFieldSpec } from "@geonosis/ui/data-table";
import { EmptyState } from "@geonosis/ui/patterns/empty-state";
import { TruncatedText } from "@geonosis/ui/value";
import { useLingui } from "@lingui/react/macro";
import { linkOptions } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { EntityList } from "../../components/entity-list";
import { groupBy } from "../../components/group-by";
import { useWaiting } from "../../components/use-waiting";
import { WaitsForYou } from "../../components/waits-for-you";
import { GoalProgress } from "./goal-progress";
import { HORIZONS } from "./horizons";

const SCOPE = catalog.scope("goals.list", {
	namespace: "goals.list",
	context: "entityList",
});

interface GoalRow extends GoalSummary {
	id: string;
}

const goalLink = ({ number }: GoalSummary) =>
	linkOptions({ to: "/goals/$number", params: { number } });

interface GoalListProps {
	goals: ReadonlyArray<GoalSummary>;
	/** Not every goal is loaded. */
	hasMore: boolean;
}

export function GoalList({ goals, hasMore }: GoalListProps) {
	const { i18n, t } = useLingui();
	const waiting = useWaiting();
	const specs: EntityFieldSpec<GoalRow>[] = [
		{
			id: "progress",
			label: t`Progress`,
			list: {
				place: "leading",
				width: 4,
				render: (goal) => <GoalProgress goal={goal} />,
			},
		},
		{
			id: "outcome",
			label: t`Outcome`,
			list: {
				place: "title",
				render: ({ outcome }) => <InlineMarkdown source={outcome} />,
			},
		},
		{
			id: "waits",
			label: t`Waits for you`,
			list: {
				place: "after-title",
				render: ({ number }) =>
					waiting.ofGoal(number).length > 0 ? <WaitsForYou /> : null,
			},
		},
		{
			id: "product",
			label: t`Product`,
			list: {
				place: "meta",
				width: 28,
				render: ({ product }) => <TruncatedText text={product} />,
			},
		},
		{
			id: "issues",
			label: t`Issues`,
			list: {
				place: "meta",
				width: 28,
				align: "right",
				render: ({ issues, closed }) =>
					issues === 0 ? t`No issues` : t`${closed} of ${issues} closed`,
			},
		},
	];
	return (
		<EntityList
			scope={SCOPE}
			records={goals.map((goal) => ({ ...goal, id: String(goal.number) }))}
			specs={specs}
			rows={{
				groups: groupBy({
					values: horizons,
					valueOf: ({ horizon }) => horizon,
					header: (horizon) => ({ title: i18n._(HORIZONS[horizon]) }),
					hasMore,
				}),
			}}
			rowTitle={({ outcome }) => inlineMarkdownText(outcome)}
			rowLink={goalLink}
			empty={<EmptyState title={t`No goals yet`} />}
		/>
	);
}
