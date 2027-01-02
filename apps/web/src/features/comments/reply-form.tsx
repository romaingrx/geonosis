import { type Comment, replyToCommentMutation } from "@geonosis/logic/comments";
import { markdownLine } from "@geonosis/ui/components/markdown";
import { SubmitButton } from "@geonosis/ui/forms";
import { Trans, useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApiClient } from "../../use-api-client";
import { CommentComposer } from "./comment-composer";
import type { Comments } from "./use-comments";

const RESOLVE = "resolve";

interface ReplyFormProps {
	comments: Comments;
	comment: Comment;
	text: string | null;
	/** Also when a form that is gone sends it. */
	isSent: boolean;
	onWrite: (text: string | null) => void;
	onClose: () => void;
	onResolved: () => void;
	onReopened: (() => void) | undefined;
}

export function ReplyForm({
	comments: { shownBy },
	comment: { id, text: comment, resolved },
	text: draft,
	isSent,
	onWrite,
	onClose,
	onResolved,
	onReopened,
}: ReplyFormProps) {
	const client = useApiClient();
	const { t } = useLingui();
	const { mutate, error, isPending, variables } = useMutation({
		...replyToCommentMutation(client, useQueryClient(), {
			comment: id,
			shownBy,
		}),
		onSuccess: (_, { resolve }) => {
			onClose();
			if (resolve) onResolved();
			else if (resolved) onReopened?.();
		},
	});
	const line = markdownLine(comment);
	const isResolving = variables?.resolve === true;
	return (
		<CommentComposer
			name={t`Reply to “${line}”`}
			label={t`Reply`}
			text={draft}
			isSent={isSent}
			error={error}
			onWrite={onWrite}
			onSend={(text, action) => mutate({ text, resolve: action === RESOLVE })}
			onClose={onClose}
		>
			<SubmitButton
				variant="outline"
				size="sm"
				pending={isPending && !isResolving}
				disabled={isSent}
			>
				{resolved ? <Trans>Reply and reopen</Trans> : <Trans>Reply</Trans>}
			</SubmitButton>
			{resolved ? null : (
				<SubmitButton
					value={RESOLVE}
					variant="outline"
					size="sm"
					hotkey="Mod+Alt+Enter"
					pending={isPending && isResolving}
					disabled={isSent}
				>
					<Trans>Reply and resolve</Trans>
				</SubmitButton>
			)}
		</CommentComposer>
	);
}
