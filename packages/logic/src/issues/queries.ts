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
import { SAVED, sdkPagesQuery, sdkQuery } from "../clients";
import { issueKeys, type PartFile } from "./keys";

export function issueQueryOptions(client: Client, number: number) {
	return sdkQuery({
		queryKey: issueKeys.detail(number),
		schema: zGetIssueResponse,
		send: (signal) => getIssue({ client, path: { number }, signal }),
		changesWith: [SAVED],
	});
}

/** What a person needs to decide on the change of the issue. */
export function issueChangeQueryOptions(client: Client, number: number) {
	return sdkQuery({
		queryKey: issueKeys.change(number),
		schema: zGetIssueChangeResponse,
		send: (signal) => getIssueChange({ client, path: { number }, signal }),
		changesWith: [SAVED],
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
		changesWith: [SAVED],
	});
}

export function issueListQueryOptions(client: Client) {
	return sdkPagesQuery({
		queryKey: issueKeys.list(),
		schema: zListIssuesResponse,
		send: (cursor, signal) => listIssues({ client, query: { cursor }, signal }),
		changesWith: [SAVED],
	});
}

/** The issues of one goal, from new to old. */
export function goalIssuesQueryOptions(client: Client, goal: number) {
	return sdkPagesQuery({
		queryKey: issueKeys.ofGoal(goal),
		schema: zListIssuesResponse,
		send: (cursor, signal) =>
			listIssues({ client, query: { goal, cursor }, signal }),
		changesWith: [SAVED],
	});
}

/** What happened to the issue, from new to old. */
export function issueHistoryQueryOptions(client: Client, number: number) {
	return sdkPagesQuery({
		queryKey: issueKeys.history(number),
		schema: zGetIssueHistoryResponse,
		send: (cursor, signal) =>
			getIssueHistory({ client, path: { number }, query: { cursor }, signal }),
		changesWith: [SAVED],
	});
}
