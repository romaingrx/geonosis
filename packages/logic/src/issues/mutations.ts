import type { Client } from "@geonosis/api/client";
import {
	answerDecision,
	createIssue,
	resolveComment,
	writeComment,
} from "@geonosis/api/sdk";
import type {
	Comment,
	Issue,
	NewAnswer,
	NewComment,
	NewIssue,
} from "@geonosis/api/types";
import {
	zAnswerDecisionResponse,
	zCreateIssueResponse,
	zResolveCommentResponse,
	zWriteCommentResponse,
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

/** Reloads after a failure too: the part may have changed. */
export function writeCommentMutation(
	client: Client,
	queryClient: QueryClient,
	issue: number,
) {
	return mutationOptions<Comment, RequestError, NewComment>({
		mutationFn: (body) =>
			unwrapSdk(
				writeComment({ client, path: { number: issue }, body }),
				zWriteCommentResponse,
			),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: issueKeys.detail(issue) }),
	});
}

export function resolveCommentMutation(
	client: Client,
	queryClient: QueryClient,
	issue: number,
) {
	return mutationOptions<void, RequestError, string>({
		mutationFn: (id) =>
			unwrapSdk(
				resolveComment({ client, path: { id } }),
				zResolveCommentResponse,
			),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: issueKeys.detail(issue) }),
	});
}
