import type { Client } from "@geonosis/api/client";
import { getIssue } from "@geonosis/api/sdk";
import type { Issue } from "@geonosis/api/types";
import { zGetIssueResponse } from "@geonosis/api/zod";
import { queryOptions } from "@tanstack/react-query";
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
