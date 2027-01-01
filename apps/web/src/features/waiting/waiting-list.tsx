import type { OpenDecision } from "@geonosis/logic/issues";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { StatusDot } from "@geonosis/ui/components/status";
import { Time } from "@geonosis/ui/components/timezone";
import {
	DataList,
	type DataListGroup,
	type EntityFieldSpec,
	useRecordTable,
} from "@geonosis/ui/data-table";
import { EmptyState } from "@geonosis/ui/patterns/empty-state";
import { EntityListLayout } from "@geonosis/ui/patterns/entity-list-layout";
import { useLingui } from "@lingui/react/macro";
import { Link, linkOptions, useNavigate } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { useListHighlight } from "../../commands/list-highlights";
import { useListCommands } from "../../commands/use-list-commands";

const SCOPE = catalog.scope("waiting.list", {
	namespace: "waiting.list",
	context: "entityList",
});

/** The page that asks the question. */
const answerLink = ({ issue }: OpenDecision) =>
	linkOptions({ to: "/issues/$number", params: { number: issue.number } });

export function WaitingList({
	decisions,
}: {
	/** From old to new. */
	decisions: ReadonlyArray<OpenDecision>;
}) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const cursor = useListHighlight(SCOPE);
	useListCommands(SCOPE, {
		hasRows: decisions.length > 0,
		cursor,
		open: (id) => {
			const decision = decisions.find((one) => one.id === id);
			if (decision) void navigate(answerLink(decision));
		},
	});

	const specs: EntityFieldSpec<OpenDecision>[] = [
		{
			id: "state",
			label: t`State`,
			list: {
				place: "leading",
				width: 4,
				render: () => <StatusDot tone="accent" decorative />,
			},
		},
		{
			id: "question",
			label: t`Question`,
			list: {
				place: "title",
				render: ({ question }) => <InlineMarkdown source={question} />,
			},
		},
		{
			id: "about",
			label: t`About`,
			list: {
				place: "detail",
				render: ({ goal, issue }) => (
					<>
						{goal === null ? `#${issue.number} ` : `${t`Goal ${goal}`} · `}
						<InlineMarkdown source={issue.title} />
					</>
				),
			},
		},
		{
			id: "asked",
			label: t`Asked`,
			list: {
				place: "meta",
				width: 28,
				align: "right",
				render: ({ asked_at }) => <Time date={asked_at} format="compact" />,
			},
		},
	];
	const table = useRecordTable<OpenDecision>({
		specs,
		records: decisions,
		rowTitle: ({ question }) => question,
	});

	return (
		<EntityListLayout title={t`Waiting for you`}>
			<DataList
				table={table}
				groups={byProduct}
				highlight={cursor}
				rowLink={(row, props) => <Link {...answerLink(row)} {...props} />}
				empty={<EmptyState title={t`Nothing waits for you`} />}
			/>
		</EntityListLayout>
	);
}

function byProduct(
	rows: ReadonlyArray<OpenDecision>,
): DataListGroup<OpenDecision>[] {
	const products = new Set(rows.map(({ issue }) => issue.product));
	return [...products].map((product) => {
		const members = rows.filter(({ issue }) => issue.product === product);
		return {
			id: product,
			title: product,
			rows: members,
			count: members.length,
		};
	});
}
