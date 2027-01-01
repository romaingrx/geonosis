import { type RequestError, toDisplayableError } from "@geonosis/logic/errors";
import { type Issue, issueStates } from "@geonosis/logic/issues";
import { LoadMoreButton } from "@geonosis/ui/components/load-more";
import {
	InlineMarkdown,
	inlineMarkdownText,
} from "@geonosis/ui/components/markdown";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { Text } from "@geonosis/ui/components/text";
import {
	DataList,
	type DataListGroup,
	type EntityFieldSpec,
	useRecordTable,
} from "@geonosis/ui/data-table";
import { EmptyState } from "@geonosis/ui/patterns/empty-state";
import { EntityListLayout } from "@geonosis/ui/patterns/entity-list-layout";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { TruncatedText } from "@geonosis/ui/value";
import { useLingui } from "@lingui/react/macro";
import { linkOptions, Link, useNavigate } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { useListHighlight } from "../../commands/list-highlights";
import { useListCommands } from "../../commands/use-list-commands";
import { ISSUE_STATES } from "./issue-state";

const SCOPE = catalog.scope("issues.list", {
	namespace: "issues.list",
	context: "entityList",
});

interface IssueRow extends Issue {
	id: string;
}

const issueLink = (number: number) =>
	linkOptions({ to: "/issues/$number", params: { number } });

interface IssueListProps {
	issues: ReadonlyArray<Issue>;
	hasMore: boolean;
	loadingMore: boolean;
	loadMoreError: RequestError | null;
	onLoadMore: () => void;
}

export function IssueList({
	issues,
	hasMore,
	loadingMore,
	loadMoreError,
	onLoadMore,
}: IssueListProps) {
	const { i18n, t } = useLingui();
	const navigate = useNavigate();
	const cursor = useListHighlight(SCOPE);
	useListCommands(SCOPE, {
		hasRows: issues.length > 0,
		cursor,
		open: (id) => void navigate(issueLink(Number(id))),
	});

	const specs: EntityFieldSpec<IssueRow>[] = [
		{
			id: "number",
			label: t`Number`,
			list: {
				place: "leading",
				render: ({ number }) => (
					<Text as="span" tone="muted" tabular>{`#${number}`}</Text>
				),
			},
		},
		{
			id: "title",
			label: t`Title`,
			list: {
				place: "title",
				render: ({ title }) => <InlineMarkdown source={title} />,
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
			id: "owner",
			label: t`Owner`,
			list: {
				place: "meta",
				width: 28,
				align: "right",
				render: ({ owner }) => <TruncatedText text={owner} />,
			},
		},
	];
	const table = useRecordTable<IssueRow>({
		specs,
		records: issues.map((issue) => ({ ...issue, id: String(issue.number) })),
		rowTitle: ({ title }) => inlineMarkdownText(title),
	});

	const byState = (rows: ReadonlyArray<IssueRow>): DataListGroup<IssueRow>[] =>
		issueStates.flatMap((state) => {
			const members = rows.filter((row) => row.state === state);
			if (members.length === 0) return [];
			const { label, stage } = ISSUE_STATES[state];
			return [
				{
					id: state,
					title: i18n._(label),
					icon: <StatusGlyph stage={stage} decorative />,
					rows: members,
					count: hasMore ? undefined : members.length,
				},
			];
		});

	return (
		<EntityListLayout title={t`Issues`}>
			<DataList
				table={table}
				groups={byState}
				highlight={cursor}
				rowLink={(row, props) => <Link {...issueLink(row.number)} {...props} />}
				empty={<EmptyState title={t`No issues yet`} />}
			/>
			{loadMoreError ? (
				<QueryError
					error={toDisplayableError(loadMoreError)}
					onRetry={onLoadMore}
				/>
			) : (
				<LoadMoreButton
					hasMore={hasMore}
					loading={loadingMore}
					onLoadMore={onLoadMore}
				/>
			)}
		</EntityListLayout>
	);
}
