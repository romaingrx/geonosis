import type { Client } from "@geonosis/api/client";
import {
	answerDecision,
	createIssue,
	reopenComment,
	replyToComment,
	resolveComment,
	writeComment,
} from "@geonosis/api/sdk";
import type {
	Comment,
	CommentReply,
	Issue,
	NewAnswer,
	NewComment,
	NewIssue,
	NewReply,
} from "@geonosis/api/types";
import {
	zAnswerDecisionResponse,
	zCreateIssueResponse,
	zReopenCommentResponse,
	zReplyToCommentResponse,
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

/** One reply can be written in several places, so each of them sees that it is sent. */
export const replyKey = (comment: string) => ["reply", comment] as const;

export function replyToCommentMutation(
	client: Client,
	queryClient: QueryClient,
	{ issue, comment }: { issue: number; comment: string },
) {
	return mutationOptions<CommentReply, RequestError, NewReply>({
		mutationKey: replyKey(comment),
		mutationFn: (body) =>
			unwrapSdk(
				replyToComment({ client, path: { id: comment }, body }),
				zReplyToCommentResponse,
			),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: issueKeys.detail(issue) }),
	});
}

export interface SettleComment {
	comment: string;
	/** False opens it again. */
	isResolved: boolean;
}

export function settleCommentMutation(
	client: Client,
	queryClient: QueryClient,
	issue: number,
) {
	return mutationOptions<void, RequestError, SettleComment>({
		mutationFn: ({ comment: id, isResolved }) =>
			isResolved
				? unwrapSdk(
						resolveComment({ client, path: { id } }),
						zResolveCommentResponse,
					)
				: unwrapSdk(
						reopenComment({ client, path: { id } }),
						zReopenCommentResponse,
					),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: issueKeys.detail(issue) }),
	});
}
