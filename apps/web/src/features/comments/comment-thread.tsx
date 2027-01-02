import {
	type Comment,
	replyKey,
	settleCommentMutation,
} from "@geonosis/logic/comments";
import { Button } from "@geonosis/ui/button";
import { IconButton } from "@geonosis/ui/components/icon-button";
import { markdownLine, MarkdownView } from "@geonosis/ui/components/markdown";
import { Thread, ThreadMessage } from "@geonosis/ui/components/thread";
import { Time } from "@geonosis/ui/components/timezone";
import { ErrorText } from "@geonosis/ui/forms";
import { CheckIcon, RestoreIcon } from "@geonosis/ui/icons";
import { Trans, useLingui } from "@lingui/react/macro";
import {
	useIsMutating,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import { useRef } from "react";
import { saveErrorText } from "../../components/save-error-text";
import { useApiClient } from "../../use-api-client";
import { ReplyForm } from "./reply-form";
import type { Comments, ThreadPlace } from "./use-comments";

interface CommentThreadProps {
	comments: Comments;
	comment: Comment;
	place: ThreadPlace;
	isBare: boolean;
	/** The thread can be folded then, so the focus needs another place. */
	onResolved: () => void;
	/** Runs also after a reply, which opens the thread again. */
	onReopened?: () => void;
}

/** A comment with its replies, which a person can answer, resolve and reopen. */
export function CommentThread({
	comments,
	comment,
	place,
	isBare,
	onResolved,
	onReopened,
}: CommentThreadProps) {
	const { id, by, text, at, replies, resolved } = comment;
	const client = useApiClient();
	const { t } = useLingui();
	const settleButton = useRef<HTMLButtonElement>(null);
	const isSending = useIsMutating({ mutationKey: replyKey(id) }) > 0;
	const draft = comments.replies.get(id);
	const write = (words: string | null) =>
		comments.writeReply(id, { text: words, place });
	const { mutate, error, isPending } = useMutation({
		...settleCommentMutation(client, useQueryClient(), comments.shownBy),
		onSuccess: (_, { isResolved }) => {
			if (isResolved) onResolved();
			else onReopened?.();
		},
	});
	const line = markdownLine(text);
	const writer = <strong>{resolved?.by}</strong>;
	return (
		<Thread
			isBare={isBare}
			resolved={
				resolved ? (
					<Trans>
						{writer} resolved this <Time date={resolved.at} format="compact" />
					</Trans>
				) : null
			}
			action={
				<IconButton
					ref={settleButton}
					label={
						resolved
							? t`Reopen the comment “${line}”`
							: t`Resolve the comment “${line}”`
					}
					tooltip={resolved ? t`Reopen` : t`Resolve`}
					disabled={isPending}
					focusableWhenDisabled
					onClick={() => mutate({ comment: id, isResolved: !resolved })}
				>
					{resolved ? <RestoreIcon /> : <CheckIcon />}
				</IconButton>
			}
			footer={
				<>
					{error === null ? null : (
						<ErrorText>{saveErrorText(error)}</ErrorText>
					)}
					{draft?.place === place ? (
						<ReplyForm
							comments={comments}
							comment={comment}
							text={draft.text}
							isSent={isSending}
							onWrite={write}
							onClose={() => {
								comments.dropReply(id);
								settleButton.current?.focus();
							}}
							onResolved={onResolved}
							onReopened={onReopened}
						/>
					) : (
						<Button
							variant="ghost"
							size="sm"
							className="-mx-2.5 -my-1 justify-start text-muted-foreground"
							disabled={isSending}
							aria-label={
								draft?.text
									? t`Continue your reply to “${line}”`
									: t`Reply to “${line}”`
							}
							onClick={() => write(draft?.text ?? null)}
						>
							{draft?.text ? (
								<Trans>Continue your reply</Trans>
							) : (
								<Trans>Reply…</Trans>
							)}
						</Button>
					)}
				</>
			}
		>
			<ThreadMessage name={by} time={at}>
				<MarkdownView source={text} />
			</ThreadMessage>
			{replies.map((reply) => (
				<ThreadMessage key={reply.id} name={reply.by} time={reply.at}>
					<MarkdownView source={reply.text} />
				</ThreadMessage>
			))}
		</Thread>
	);
}
