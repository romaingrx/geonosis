import type { Client } from "@geonosis/api/client";
import {
	getIssue,
	getIssueChange,
	getIssueCode,
	getIssueHistory,
	listIssues,
	listOpenDecisions,
} from "@geonosis/api/sdk";
import type {
	ChangeDetails,
	ChangedCode,
	Issue,
	OpenDecisions,
	PageIssue,
	PageIssueEvent,
} from "@geonosis/api/types";
import {
	zGetIssueChangeResponse,
	zGetIssueCodeResponse,
	zGetIssueHistoryResponse,
	zGetIssueResponse,
	zListIssuesResponse,
	zListOpenDecisionsResponse,
} from "@geonosis/api/zod";
import {
	type InfiniteData,
	infiniteQueryOptions,
	type QueryState,
	queryOptions,
} from "@tanstack/react-query";
import { unwrapSdk } from "../clients";
import type { RequestError } from "../errors";
import { issueKeys } from "./keys";

/** An agent or core can change an issue at any time. */
const REFRESH_INTERVAL_MS = 5000;
const REFRESH_INTERVAL_AFTER_FAILED_PAGE_MS = 60_000;

/** A refresh clears the error of a next page, so a person gets time to read it. */
function refreshPages({ state }: { state: QueryState<unknown, RequestError> }) {
	const isNextPageFailed =
		state.status === "error" && state.fetchMeta?.fetchMore !== undefined;
	return isNextPageFailed
		? REFRESH_INTERVAL_AFTER_FAILED_PAGE_MS
		: REFRESH_INTERVAL_MS;
}

export function issueQueryOptions(client: Client, number: number) {
	return queryOptions<
		Issue,
		RequestError,
		Issue,
		ReturnType<typeof issueKeys.detail>
	>({
		queryKey: issueKeys.detail(number),
		queryFn: ({ signal }) =>
			unwrapSdk(
				getIssue({ client, path: { number }, signal }),
				zGetIssueResponse,
			),
		refetchInterval: REFRESH_INTERVAL_MS,
	});
}

/** What a person needs to decide on the change of the issue. */
export function issueChangeQueryOptions(client: Client, number: number) {
	return queryOptions<
		ChangeDetails,
		RequestError,
		ChangeDetails,
		ReturnType<typeof issueKeys.change>
	>({
		queryKey: issueKeys.change(number),
		queryFn: ({ signal }) =>
			unwrapSdk(
				getIssueChange({ client, path: { number }, signal }),
				zGetIssueChangeResponse,
			),
		refetchInterval: REFRESH_INTERVAL_MS,
	});
}

const CODE_STALE_TIME_MS = 60_000;

/** The code that a question about a merge covers. Only a landing on a newer
 *  main changes it, so it does not refresh by itself. */
export function issueCodeQueryOptions(
	client: Client,
	number: number,
	decision: string,
) {
	return queryOptions<
		ChangedCode,
		RequestError,
		ChangedCode,
		ReturnType<typeof issueKeys.code>
	>({
		queryKey: issueKeys.code(number, decision),
		queryFn: ({ signal }) =>
			unwrapSdk(
				getIssueCode({
					client,
					path: { number },
					query: { decision },
					signal,
				}),
				zGetIssueCodeResponse,
			),
		staleTime: CODE_STALE_TIME_MS,
	});
}

/** The questions of all issues that wait for the person, from old to new. */
export function openDecisionsQueryOptions(client: Client) {
	return queryOptions<
		OpenDecisions,
		RequestError,
		OpenDecisions,
		ReturnType<typeof issueKeys.openDecisions>
	>({
		queryKey: issueKeys.openDecisions(),
		queryFn: ({ signal }) =>
			unwrapSdk(
				listOpenDecisions({ client, signal }),
				zListOpenDecisionsResponse,
			),
		refetchInterval: REFRESH_INTERVAL_MS,
	});
}

type IssuePages = InfiniteData<PageIssue, string | undefined>;

export function issueListQueryOptions(client: Client) {
	return infiniteQueryOptions<
		PageIssue,
		RequestError,
		IssuePages,
		ReturnType<typeof issueKeys.list>,
		string | undefined
	>({
		queryKey: issueKeys.list(),
		queryFn: ({ pageParam: cursor, signal }) =>
			unwrapSdk(
				listIssues({ client, query: { cursor }, signal }),
				zListIssuesResponse,
			),
		initialPageParam: undefined,
		getNextPageParam: (page) => page.next,
		refetchInterval: refreshPages,
	});
}

type HistoryPages = InfiniteData<PageIssueEvent, string | undefined>;

/** What happened to the issue, from new to old. */
export function issueHistoryQueryOptions(client: Client, number: number) {
	return infiniteQueryOptions<
		PageIssueEvent,
		RequestError,
		HistoryPages,
		ReturnType<typeof issueKeys.history>,
		string | undefined
	>({
		queryKey: issueKeys.history(number),
		queryFn: ({ pageParam: cursor, signal }) =>
			unwrapSdk(
				getIssueHistory({
					client,
					path: { number },
					query: { cursor },
					signal,
				}),
				zGetIssueHistoryResponse,
			),
		initialPageParam: undefined,
		getNextPageParam: (page) => page.next,
		refetchInterval: refreshPages,
	});
}
