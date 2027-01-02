import { type Issue, issueStates } from "@geonosis/logic/issues";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { EmptyState } from "@geonosis/ui/patterns/empty-state";
import { useLingui } from "@lingui/react/macro";
import { catalog } from "../../commands/catalog";
import { groupBy } from "../../components/group-by";
import { type IssueRow, IssueRows } from "./issue-rows";
import { ISSUE_STATES } from "./issue-state";

const SCOPE = catalog.scope("issues.list", {
	namespace: "issues.list",
	context: "entityList",
});

interface IssueListProps {
	issues: ReadonlyArray<Issue>;
	/** Not every issue is loaded. */
	hasMore: boolean;
}

export function IssueList({ issues, hasMore }: IssueListProps) {
	const { i18n, t } = useLingui();
	const groups = groupBy({
		values: issueStates,
		valueOf: ({ state }: IssueRow) => state,
		header: (state) => ({
			title: i18n._(ISSUE_STATES[state].label),
			icon: <StatusGlyph stage={ISSUE_STATES[state].stage} decorative />,
		}),
		hasMore,
	});
	return (
		<IssueRows
			scope={SCOPE}
			issues={issues}
			fields={["number", "title", "waits", "product", "owner"]}
			rows={{ groups }}
			empty={<EmptyState title={t`No issues yet`} />}
		/>
	);
}
