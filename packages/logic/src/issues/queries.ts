import type { Client } from "@geonosis/api/client";
import {
	getIssue,
	getIssueChange,
	getIssueCode,
	getIssueCodeOrigins,
	getIssueHistory,
	listIssues,
	listOpenDecisions,
} from "@geonosis/api/sdk";
import {
	zGetIssueChangeResponse,
	zGetIssueCodeOriginsResponse,
	zGetIssueCodeResponse,
	zGetIssueHistoryResponse,
	zGetIssueResponse,
	zListIssuesResponse,
	zListOpenDecisionsResponse,
} from "@geonosis/api/zod";
import type { QueryState } from "@tanstack/react-query";
import { sdkPagesQuery, sdkQuery } from "../clients";
import type { RequestError } from "../errors";
import { issueKeys, type PartFile } from "./keys";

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
	return sdkQuery({
		queryKey: issueKeys.detail(number),
		schema: zGetIssueResponse,
		send: (signal) => getIssue({ client, path: { number }, signal }),
		refetchInterval: REFRESH_INTERVAL_MS,
	});
}

/** What a person needs to decide on the change of the issue. */
export function issueChangeQueryOptions(client: Client, number: number) {
	return sdkQuery({
		queryKey: issueKeys.change(number),
		schema: zGetIssueChangeResponse,
		send: (signal) => getIssueChange({ client, path: { number }, signal }),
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
	return sdkQuery({
		queryKey: issueKeys.code(number, decision),
		schema: zGetIssueCodeResponse,
		send: (signal) =>
			getIssueCode({ client, path: { number }, query: { decision }, signal }),
		staleTime: CODE_STALE_TIME_MS,
	});
}

/** Where the older lines of a file came from. What is on main stays as it is. */
export function lineOriginsQueryOptions(
	client: Client,
	number: number,
	file: PartFile,
) {
	const { decision, part, path } = file;
	return sdkQuery({
		queryKey: issueKeys.lineOrigins(number, file),
		schema: zGetIssueCodeOriginsResponse,
		send: (signal) =>
			getIssueCodeOrigins({
				client,
				path: { number },
				query: { decision, part, path },
				signal,
			}),
		staleTime: "static",
	});
}

/** The questions of all issues that wait for the person, from old to new. */
export function openDecisionsQueryOptions(client: Client) {
	return sdkQuery({
		queryKey: issueKeys.openDecisions(),
		schema: zListOpenDecisionsResponse,
		send: (signal) => listOpenDecisions({ client, signal }),
		refetchInterval: REFRESH_INTERVAL_MS,
	});
}

export function issueListQueryOptions(client: Client) {
	return sdkPagesQuery({
		queryKey: issueKeys.list(),
		schema: zListIssuesResponse,
		send: (cursor, signal) => listIssues({ client, query: { cursor }, signal }),
		refetchInterval: refreshPages,
	});
}

/** What happened to the issue, from new to old. */
export function issueHistoryQueryOptions(client: Client, number: number) {
	return sdkPagesQuery({
		queryKey: issueKeys.history(number),
		schema: zGetIssueHistoryResponse,
		send: (cursor, signal) =>
			getIssueHistory({ client, path: { number }, query: { cursor }, signal }),
		refetchInterval: refreshPages,
	});
}
