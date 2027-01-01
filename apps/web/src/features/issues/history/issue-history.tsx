import type { Client } from "@geonosis/api/client";
import { toDisplayableError } from "@geonosis/logic/errors";
import { issueHistoryQueryOptions } from "@geonosis/logic/issues";
import { LoadMoreButton } from "@geonosis/ui/components/load-more";
import { ShowMoreButton, useShowMore } from "@geonosis/ui/components/show-more";
import { Timeline } from "@geonosis/ui/components/timeline";
import { TimelineSkeleton } from "@geonosis/ui/patterns/loading";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { useInfiniteQuery } from "@tanstack/react-query";
import { type HistoryItem, historyItems } from "./history-items";
import { HistoryLine } from "./history-line";
import { RunLine } from "./run-line";

const SHOWN_AT_FIRST = 5;

interface IssueHistoryProps {
	client: Client;
	number: number;
}

/** What happened to the issue. It loads and fails without the rest of the page. */
export function IssueHistory({ client, number }: IssueHistoryProps) {
	const { t } = useLingui();
	const query = useInfiniteQuery(issueHistoryQueryOptions(client, number));
	const { data, error, isFetchingNextPage, refetch, fetchNextPage } = query;
	const failure = isFetchingNextPage ? null : error;
	const { shown, hidden, expanded, toggle } = useShowMore(
		historyItems(data?.pages.flatMap((page) => page.items) ?? []),
		SHOWN_AT_FIRST,
	);
	return (
		<Section title={t`History`} aria-busy={query.isPending}>
			{data ? (
				<HistoryTimeline items={shown} />
			) : failure ? null : (
				<TimelineSkeleton />
			)}
			{hidden === 0 ? null : (
				<ShowMoreButton expanded={expanded} onToggle={toggle}>
					{expanded ? t`Show only the newest` : t`Show earlier history`}
				</ShowMoreButton>
			)}
			{failure ? (
				<QueryError
					error={toDisplayableError(failure)}
					onRetry={() =>
						void (query.isFetchNextPageError ? fetchNextPage() : refetch())
					}
				/>
			) : (
				<LoadMoreButton
					hasMore={query.hasNextPage && (expanded || hidden === 0)}
					loading={isFetchingNextPage}
					onLoadMore={() => {
						if (!expanded) toggle();
						void fetchNextPage();
					}}
				/>
			)}
		</Section>
	);
}

function HistoryTimeline({ items }: { items: ReadonlyArray<HistoryItem> }) {
	const { t } = useLingui();
	return (
		<Timeline aria-label={t`History`}>
			{items.map((item) =>
				item.kind === "run" ? (
					<RunLine
						key={item.event.change.run}
						event={item.event}
						earlier={item.earlier}
					/>
				) : (
					<HistoryLine key={item.event.id} event={item.event} />
				),
			)}
		</Timeline>
	);
}
