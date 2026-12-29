import type { Client } from "@geonosis/api/client";
import { toDisplayableError } from "@geonosis/logic/errors";
import {
	type IssueEvent,
	issueHistoryQueryOptions,
} from "@geonosis/logic/issues";
import { ActivityFold } from "@geonosis/ui/components/activity";
import { LoadMoreButton } from "@geonosis/ui/components/load-more";
import { Timeline } from "@geonosis/ui/components/timeline";
import { TimelineSkeleton } from "@geonosis/ui/patterns/loading";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { useInfiniteQuery } from "@tanstack/react-query";
import { AuthorName } from "./author-name";
import { historyItems } from "./history-items";
import {
	HistoryLine,
	isRunChange,
	RunBullet,
	RunSentence,
} from "./history-line";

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
	return (
		<Section title={t`History`} aria-busy={query.isPending}>
			{data ? (
				<HistoryTimeline events={data.pages.flatMap((page) => page.items)} />
			) : failure ? null : (
				<TimelineSkeleton />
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
					hasMore={query.hasNextPage}
					loading={isFetchingNextPage}
					onLoadMore={() => void fetchNextPage()}
				/>
			)}
		</Section>
	);
}

function HistoryTimeline({ events }: { events: ReadonlyArray<IssueEvent> }) {
	const { t } = useLingui();
	return (
		<Timeline aria-label={t`History`}>
			{historyItems(events).map(({ event, earlier }) =>
				earlier.length > 0 && isRunChange(event.change) ? (
					<ActivityFold
						key={event.id}
						bullet={<RunBullet change={event.change} />}
						time={event.at}
						summary={
							<RunSentence
								author={<AuthorName author={event.by} />}
								change={event.change}
							/>
						}
					>
						{earlier.map((step) => (
							<HistoryLine key={step.id} event={step} />
						))}
					</ActivityFold>
				) : (
					<HistoryLine key={event.id} event={event} />
				),
			)}
		</Timeline>
	);
}
