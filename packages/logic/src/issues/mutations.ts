import type { Client } from "@geonosis/api/client";
import { createIssue } from "@geonosis/api/sdk";
import type { Issue, NewIssue } from "@geonosis/api/types";
import { zCreateIssueResponse } from "@geonosis/api/zod";
import type { QueryClient } from "@tanstack/react-query";
import { unwrapSdk } from "../clients";
import { buildEntityMutation } from "../mutations";
import { issueKeys } from "./keys";

export function openIssueMutation(client: Client, queryClient: QueryClient) {
	return buildEntityMutation<Issue, NewIssue>(queryClient, {
		mutationFn: (body) =>
			unwrapSdk(createIssue({ client, body }), zCreateIssueResponse),
		cacheUpdate: (issue) =>
			queryClient.setQueryData(issueKeys.detail(issue.number), issue),
		invalidateKeys: [issueKeys.list()],
	});
}
