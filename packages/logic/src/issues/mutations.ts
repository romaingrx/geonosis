import type { Client } from "@geonosis/api/client";
import { answerDecision, createIssue } from "@geonosis/api/sdk";
import type { Issue, NewAnswer, NewIssue } from "@geonosis/api/types";
import {
	zAnswerDecisionResponse,
	zCreateIssueResponse,
} from "@geonosis/api/zod";
import { mutationOptions, type QueryClient } from "@tanstack/react-query";
import { unwrapSdk } from "../clients";
import type { RequestError } from "../errors";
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

export interface AnswerToDecision {
	decision: string;
	answer: NewAnswer;
}

/** Answers a question about the issue. Also a failed answer loads the issue again,
 *  because it can mean that the question changed or that the answer was saved. */
export function answerDecisionMutation(
	client: Client,
	queryClient: QueryClient,
	issue: number,
) {
	return mutationOptions<void, RequestError, AnswerToDecision>({
		mutationFn: ({ decision, answer }) =>
			unwrapSdk(
				answerDecision({ client, path: { id: decision }, body: answer }),
				zAnswerDecisionResponse,
			),
		onSettled: () => {
			void queryClient.invalidateQueries({ queryKey: issueKeys.detail(issue) });
		},
	});
}
