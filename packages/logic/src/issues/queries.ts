import type { Client } from "@geonosis/api/client";
import { getIssue, listIssues } from "@geonosis/api/sdk";
import type { Issue, PageIssue } from "@geonosis/api/types";
import { zGetIssueResponse, zListIssuesResponse } from "@geonosis/api/zod";
import {
	type InfiniteData,
	infiniteQueryOptions,
	queryOptions,
} from "@tanstack/react-query";
import { unwrapSdk } from "../clients";
import type { RequestError } from "../errors";
import { issueKeys } from "./keys";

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
	});
}

type IssuePages = InfiniteData<PageIssue, string | undefined>;

/** The issues from new to old, one page after the other. */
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
	});
}
