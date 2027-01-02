import { type Comment, settleCommentMutation } from "@geonosis/logic/issues";
import { Button } from "@geonosis/ui/button";
import { IconButton } from "@geonosis/ui/components/icon-button";
import { markdownLine, MarkdownView } from "@geonosis/ui/components/markdown";
import { Thread, ThreadMessage } from "@geonosis/ui/components/thread";
import { Time } from "@geonosis/ui/components/timezone";
import { ErrorText } from "@geonosis/ui/forms";
import { CheckIcon, RestoreIcon } from "@geonosis/ui/icons";
import { Trans, useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { saveErrorText } from "../../../components/save-error-text";
import { useApiClient } from "../../../use-api-client";
import { ReplyForm } from "./reply-form";
import type { Comments } from "./use-comments";

interface CommentThreadProps {
	comments: Comments;
	comment: Comment;
	/** The thread can be folded then, so the focus needs another place. */
	onResolved?: () => void;
}

/** A comment with its replies, which a person can answer, resolve and reopen. */
export function CommentThread({
	comments,
	comment,
	onResolved,
}: CommentThreadProps) {
	const { id, by, text, at, replies, resolved } = comment;
	const client = useApiClient();
	const { t } = useLingui();
	const settleButton = useRef<HTMLButtonElement>(null);
	const isDrafted = comments.replies.has(id);
	// The same thread can be on the page twice. Only one of them opens its box.
	const [isHere, setIsHere] = useState(isDrafted);
	const { mutate, error, isPending } = useMutation({
		...settleCommentMutation(client, useQueryClient(), comments.issue),
		onSuccess: (_, { isResolved }) => {
			if (isResolved) onResolved?.();
		},
	});
	const line = markdownLine(text);
	const writer = <strong>{resolved?.by}</strong>;
	return (
		<Thread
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
					{isHere && isDrafted ? (
						<ReplyForm
							comments={comments}
							comment={comment}
							onClose={() => {
								comments.dropReply(id);
								setIsHere(false);
								settleButton.current?.focus();
							}}
							onResolved={() => onResolved?.()}
						/>
					) : (
						<Button
							variant="ghost"
							size="sm"
							className="-my-1 -ml-2.5 w-fit text-muted-foreground"
							aria-label={t`Reply to “${line}”`}
							onClick={() => {
								setIsHere(true);
								if (!isDrafted) comments.writeReply(id, null);
							}}
						>
							<Trans>Reply</Trans>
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
