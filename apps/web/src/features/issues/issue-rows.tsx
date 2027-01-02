import type { Issue } from "@geonosis/logic/issues";
import {
	InlineMarkdown,
	inlineMarkdownText,
} from "@geonosis/ui/components/markdown";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { Text } from "@geonosis/ui/components/text";
import type { EntityFieldSpec } from "@geonosis/ui/data-table";
import { TruncatedText } from "@geonosis/ui/value";
import { useLingui } from "@lingui/react/macro";
import { linkOptions } from "@tanstack/react-router";
import type { ComponentProps } from "react";
import { EntityList } from "../../components/entity-list";
import { useWaiting } from "../../components/use-waiting";
import { WaitsForYou } from "../../components/waits-for-you";
import { ISSUE_STATES } from "./issue-state";

export interface IssueRow extends Issue {
	id: string;
}

type IssueField =
	| "glyph"
	| "number"
	| "title"
	| "waits"
	| "state"
	| "product"
	| "owner";

interface IssueRowsProps extends Pick<
	ComponentProps<typeof EntityList<IssueRow>>,
	"scope" | "rows" | "isSection" | "empty"
> {
	issues: ReadonlyArray<Issue>;
	/** What a row shows, in this order. */
	fields: ReadonlyArray<IssueField>;
}

const issueLink = ({ number }: Issue) =>
	linkOptions({ to: "/issues/$number", params: { number } });

/** Issues as rows, the same on every page that lists some. */
export function IssueRows({ issues, fields, ...list }: IssueRowsProps) {
	const { i18n, t } = useLingui();
	const waiting = useWaiting();
	const specs: Record<
		IssueField,
		Pick<EntityFieldSpec<IssueRow>, "label" | "list">
	> = {
		glyph: {
			label: t`State`,
			list: {
				place: "leading",
				width: 4,
				render: ({ state }) => (
					<StatusGlyph stage={ISSUE_STATES[state].stage} decorative />
				),
			},
		},
		number: {
			label: t`Number`,
			list: {
				place: "leading",
				render: ({ number }) => (
					<Text as="span" tone="muted" tabular>{`#${number}`}</Text>
				),
			},
		},
		title: {
			label: t`Title`,
			list: {
				place: "title",
				render: ({ title }) => <InlineMarkdown source={title} />,
			},
		},
		waits: {
			label: t`Waits for you`,
			list: {
				place: "after-title",
				render: ({ number }) =>
					waiting.ofIssue(number).length > 0 ? <WaitsForYou /> : null,
			},
		},
		state: {
			label: t`State`,
			list: {
				place: "meta",
				width: 28,
				align: "right",
				render: ({ state }) => i18n._(ISSUE_STATES[state].label),
			},
		},
		product: {
			label: t`Product`,
			list: {
				place: "meta",
				width: 28,
				render: ({ product }) => <TruncatedText text={product} />,
			},
		},
		owner: {
			label: t`Owner`,
			list: {
				place: "meta",
				width: 28,
				align: "right",
				render: ({ owner }) => <TruncatedText text={owner} />,
			},
		},
	};
	return (
		<EntityList
			{...list}
			records={issues.map((issue) => ({ ...issue, id: String(issue.number) }))}
			specs={fields.map((id) => ({ id, ...specs[id] }))}
			rowTitle={({ title }) => inlineMarkdownText(title)}
			rowLink={issueLink}
		/>
	);
}
