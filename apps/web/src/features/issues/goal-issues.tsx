import { toDisplayableError } from "@geonosis/logic/errors";
import { goalIssuesQueryOptions } from "@geonosis/logic/issues";
import { EmptyState } from "@geonosis/ui/patterns/empty-state";
import { PropertyListSkeleton } from "@geonosis/ui/patterns/loading";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { useInfiniteQuery } from "@tanstack/react-query";
import { catalog } from "../../commands/catalog";
import { NextPage } from "../../components/next-page";
import { useApiClient } from "../../use-api-client";
import { IssueRows } from "./issue-rows";

const SCOPE = catalog.scope("goals.issues", {
	namespace: "goals.issues",
	context: "entityList",
});

/** The issues of a goal. They load and fail without the rest of the page. */
export function GoalIssues({ goal }: { goal: number }) {
	const { t } = useLingui();
	const query = useInfiniteQuery(goalIssuesQueryOptions(useApiClient(), goal));
	const { data, error, refetch } = query;
	const loaded = data?.pages.flatMap((page) => page.items) ?? [];
	const issues = loaded.length;
	const closed = loaded.filter(({ state }) => state === "closed").length;
	const title = t`Issues`;
	return (
		<Section
			title={title}
			aria-busy={query.isPending}
			description={
				issues === 0 || query.hasNextPage
					? undefined
					: t`${closed} of ${issues} closed`
			}
		>
			{data ? (
				<>
					<IssueRows
						scope={SCOPE}
						issues={loaded}
						fields={["glyph", "number", "title", "waits", "state"]}
						rows={{ label: title }}
						isSection
						empty={<EmptyState variant="section" title={t`No issues yet`} />}
					/>
					<NextPage query={query} className="self-start" />
				</>
			) : error ? (
				<QueryError
					error={toDisplayableError(error)}
					onRetry={() => void refetch()}
				/>
			) : (
				<PropertyListSkeleton rows={3} />
			)}
		</Section>
	);
}
