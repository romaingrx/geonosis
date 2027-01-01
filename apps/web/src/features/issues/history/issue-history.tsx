import { toDisplayableError } from "@geonosis/logic/errors";
import {
	type ChangeDetails,
	issueHistoryQueryOptions,
} from "@geonosis/logic/issues";
import { LoadMoreButton } from "@geonosis/ui/components/load-more";
import { ShowMoreButton, useShowMore } from "@geonosis/ui/components/show-more";
import { Timeline } from "@geonosis/ui/components/timeline";
import { TimelineSkeleton } from "@geonosis/ui/patterns/loading";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useApiClient } from "../../../use-api-client";
import { askedRunIds } from "../change/asked-run-of";
import type { Comments } from "../comments/use-comments";
import { type HistoryItem, historyItems } from "./history-items";
import { HistoryLine } from "./history-line";
import { RunLine } from "./run-line";

const SHOWN_AT_FIRST = 5;

interface IssueHistoryProps {
	number: number;
	/** Undefined until it is loaded. */
	change: ChangeDetails | undefined;
	comments: Comments;
}

/** What happened to the issue. It loads and fails without the rest of the page. */
export function IssueHistory({ number, change, comments }: IssueHistoryProps) {
	const client = useApiClient();
	const { t } = useLingui();
	const query = useInfiniteQuery(issueHistoryQueryOptions(client, number));
	const { data, error, isFetchingNextPage, refetch, fetchNextPage } = query;
	const failure = isFetchingNextPage ? null : error;
	const items = historyItems(data?.pages.flatMap((page) => page.items) ?? []);
	const [readRuns, setReadRuns] = useState<ReadonlyArray<string>>([]);
	const lastRead = items.findLastIndex(
		(item) => item.kind === "run" && readRuns.includes(item.event.change.run),
	);
	// A run that a person opened stays, however many events arrive above it.
	const { shown, hidden, expanded, toggle } = useShowMore(
		items,
		Math.max(SHOWN_AT_FIRST, lastRead + 1),
	);
	const canFold = expanded ? items.length > SHOWN_AT_FIRST : hidden > 0;
	return (
		<Section title={t`Activity`} aria-busy={query.isPending}>
			{data ? (
				<HistoryTimeline
					items={shown}
					change={change}
					comments={comments}
					onReadRun={(run) => setReadRuns((runs) => [...runs, run])}
				/>
			) : failure ? null : (
				<TimelineSkeleton />
			)}
			{canFold ? (
				<ShowMoreButton
					expanded={expanded}
					onToggle={() => {
						setReadRuns([]);
						toggle();
					}}
				>
					{expanded ? t`Show only the newest` : t`Show earlier activity`}
				</ShowMoreButton>
			) : null}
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

interface HistoryTimelineProps extends Pick<
	IssueHistoryProps,
	"change" | "comments"
> {
	items: ReadonlyArray<HistoryItem>;
	/** A person opened this run. */
	onReadRun: (run: string) => void;
}

function HistoryTimeline({
	items,
	change,
	comments,
	onReadRun,
}: HistoryTimelineProps) {
	const { t } = useLingui();
	const { runs = [], decisions = [] } = change ?? {};
	const askedRuns = askedRunIds(decisions, runs);
	return (
		<Timeline aria-label={t`Activity`}>
			{items.map((item) =>
				item.kind === "run" ? (
					<RunLine
						key={item.event.change.run}
						event={item.event}
						earlier={item.earlier}
						run={runs.find(({ id }) => id === item.event.change.run)}
						// The question about this run has its comments.
						comments={
							askedRuns.has(item.event.change.run) ? undefined : comments
						}
						onRead={() => onReadRun(item.event.change.run)}
					/>
				) : (
					<HistoryLine
						key={item.event.id}
						event={item.event}
						decisions={decisions}
					/>
				),
			)}
		</Timeline>
	);
}
