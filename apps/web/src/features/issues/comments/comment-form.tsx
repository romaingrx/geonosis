import { writeCommentMutation } from "@geonosis/logic/issues";
import { SubmitButton } from "@geonosis/ui/forms";
import { Trans, useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApiClient } from "../../../use-api-client";
import { CommentComposer } from "./comment-composer";
import type { CommentDraft, Comments } from "./use-comments";

interface CommentFormProps {
	comments: Comments;
	draft: CommentDraft;
	onClose: () => void;
}

export function CommentForm({
	comments: { issue, write },
	draft: { about, name, text: draft },
	onClose,
}: CommentFormProps) {
	const client = useApiClient();
	const { t } = useLingui();
	const { mutate, error, isPending } = useMutation({
		...writeCommentMutation(client, useQueryClient(), issue),
		onSuccess: onClose,
	});
	return (
		<CommentComposer
			name={t`Comment on “${name}”`}
			label={t`Comment for the next agent`}
			text={draft}
			isSent={isPending}
			error={error}
			onWrite={(text) => write({ about, name, text })}
			onSend={(text) => mutate({ about, text })}
			onClose={onClose}
		>
			<SubmitButton variant="outline" size="sm" pending={isPending}>
				<Trans>Comment</Trans>
			</SubmitButton>
		</CommentComposer>
	);
}
