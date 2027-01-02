import { writeCommentMutation } from "@geonosis/logic/comments";
import { SubmitButton } from "@geonosis/ui/forms";
import { Trans, useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApiClient } from "../../use-api-client";
import { CommentComposer } from "./comment-composer";
import type { CommentDraft, Comments } from "./use-comments";

interface CommentFormProps {
	comments: Comments;
	draft: CommentDraft;
	onClose: () => void;
}

export function CommentForm({
	comments: { shownBy, write },
	draft,
	onClose,
}: CommentFormProps) {
	const client = useApiClient();
	const { t } = useLingui();
	const { name, text: written } = draft;
	const { mutate, error, isPending } = useMutation({
		...writeCommentMutation(client, useQueryClient(), shownBy),
		onSuccess: onClose,
	});
	return (
		<CommentComposer
			name={t`Comment on “${name}”`}
			label={t`Comment for the next agent`}
			text={written}
			isSent={isPending}
			error={error}
			onWrite={(text) => write({ ...draft, text })}
			onSend={(text) => mutate({ ...draft, text })}
			onClose={onClose}
		>
			<SubmitButton variant="outline" size="sm" pending={isPending}>
				<Trans>Comment</Trans>
			</SubmitButton>
		</CommentComposer>
	);
}
