import { type Issue, issueStates } from "@geonosis/logic/issues";
import {
	InlineMarkdown,
	inlineMarkdownText,
} from "@geonosis/ui/components/markdown";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { Text } from "@geonosis/ui/components/text";
import type { DataListGroup, EntityFieldSpec } from "@geonosis/ui/data-table";
import { EmptyState } from "@geonosis/ui/patterns/empty-state";
import { TruncatedText } from "@geonosis/ui/value";
import { useLingui } from "@lingui/react/macro";
import { linkOptions } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { EntityList } from "../../components/entity-list";
import { ISSUE_STATES } from "./issue-state";

const SCOPE = catalog.scope("issues.list", {
	namespace: "issues.list",
	context: "entityList",
});

interface IssueRow extends Issue {
	id: string;
}

const issueLink = ({ number }: Issue) =>
	linkOptions({ to: "/issues/$number", params: { number } });

interface IssueListProps {
	issues: ReadonlyArray<Issue>;
	/** Not every issue is loaded, so no group knows how many it has. */
	hasMore: boolean;
}

export function IssueList({ issues, hasMore }: IssueListProps) {
	const { i18n, t } = useLingui();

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
		<EntityList
			scope={SCOPE}
			records={issues.map((issue) => ({ ...issue, id: String(issue.number) }))}
			specs={specs}
			rows={{ groups: byState }}
			rowTitle={({ title }) => inlineMarkdownText(title)}
			rowLink={issueLink}
			empty={<EmptyState title={t`No issues yet`} />}
		/>
	);
}
