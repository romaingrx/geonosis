import type { Client } from "@geonosis/api/client";
import {
	answerDecision,
	createIssue,
	createIssueWithGoal,
} from "@geonosis/api/sdk";
import type {
	Issue,
	NewAnswer,
	NewIssue,
	NewIssueWithGoal,
} from "@geonosis/api/types";
import {
	zAnswerDecisionResponse,
	zCreateIssueResponse,
	zCreateIssueWithGoalResponse,
} from "@geonosis/api/zod";
import { mutationOptions, type QueryClient } from "@tanstack/react-query";
import { unwrapSdk } from "../clients";
import type { RequestError } from "../errors";
import { buildEntityMutation } from "../mutations";
import { issueKeys } from "./keys";

const showsOpened = (queryClient: QueryClient) => ({
	cacheUpdate: (issue: Issue) =>
		queryClient.setQueryData(issueKeys.detail(issue.number), issue),
	invalidateKeys: [issueKeys.list()],
});

export function openIssueMutation(client: Client, queryClient: QueryClient) {
	return buildEntityMutation<Issue, NewIssue>(queryClient, {
		mutationFn: (body) =>
			unwrapSdk(createIssue({ client, body }), zCreateIssueResponse),
		...showsOpened(queryClient),
	});
}

/** Saves a goal and its first issue, or neither. */
export function openIssueWithGoalMutation(
	client: Client,
	queryClient: QueryClient,
) {
	return buildEntityMutation<Issue, NewIssueWithGoal>(queryClient, {
		mutationFn: (body) =>
			unwrapSdk(
				createIssueWithGoal({ client, body }),
				zCreateIssueWithGoalResponse,
			),
		...showsOpened(queryClient),
	});
}

export interface AnswerToDecision {
	decision: string;
	answer: NewAnswer;
}

/** Reloads after a failure too: the answer may have been saved. */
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
			void queryClient.invalidateQueries({
				queryKey: issueKeys.openDecisions(),
			});
		},
	});
}
