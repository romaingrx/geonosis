import type { Client } from "@geonosis/api/client";
import {
	reopenComment,
	replyToComment,
	resolveComment,
	writeComment,
	writeDocumentComment,
} from "@geonosis/api/sdk";
import type {
	Comment,
	CommentPart,
	CommentReply,
	NewReply,
} from "@geonosis/api/types";
import {
	zReopenCommentResponse,
	zReplyToCommentResponse,
	zResolveCommentResponse,
	zWriteCommentResponse,
	zWriteDocumentCommentResponse,
} from "@geonosis/api/zod";
import { mutationOptions, type QueryClient } from "@tanstack/react-query";
import { unwrapSdk } from "../clients";
import type { RequestError } from "../errors";
import { partKey } from "./part-key";
import type { CommentTarget } from "./target";

/** The keys of every query that shows the comments. */
type ShownBy = readonly (readonly unknown[])[];

/** Reloads after a failure too: the part may have changed, or it was saved. */
const reload = (queryClient: QueryClient, shownBy: ShownBy) => () =>
	Promise.all(
		shownBy.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
	);

type WrittenComment = CommentTarget & { text: string };

function send(client: Client, { issue, about, text }: WrittenComment) {
	if (issue !== undefined) {
		return unwrapSdk(
			writeComment({ client, path: { number: issue }, body: { about, text } }),
			zWriteCommentResponse,
		);
	}
	const { source, quote } = about;
	const { document: id, version, field } = source;
	return unwrapSdk(
		writeDocumentComment({
			client,
			path: { id },
			body: { version, field, quote, text },
		}),
		zWriteDocumentCommentResponse,
	);
}

/** The form can close and open again while its comment is sent. */
export const writeKey = (about: CommentPart) =>
	["comment", partKey(about)] as const;

export function writeCommentMutation(
	client: Client,
	queryClient: QueryClient,
	{ about, shownBy }: { about: CommentPart; shownBy: ShownBy },
) {
	return mutationOptions<Comment, RequestError, WrittenComment>({
		mutationKey: writeKey(about),
		mutationFn: (comment) => send(client, comment),
		onSettled: reload(queryClient, shownBy),
	});
}

/** One reply can be written in several places, so each of them sees that it is sent. */
export const replyKey = (comment: string) => ["reply", comment] as const;

export function replyToCommentMutation(
	client: Client,
	queryClient: QueryClient,
	{ comment, shownBy }: { comment: string; shownBy: ShownBy },
) {
	return mutationOptions<CommentReply, RequestError, NewReply>({
		mutationKey: replyKey(comment),
		mutationFn: (body) =>
			unwrapSdk(
				replyToComment({ client, path: { id: comment }, body }),
				zReplyToCommentResponse,
			),
		onSettled: reload(queryClient, shownBy),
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
	shownBy: ShownBy,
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
		onSettled: reload(queryClient, shownBy),
	});
}
