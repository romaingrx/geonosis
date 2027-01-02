import { writeCommentMutation, writeKey } from "@geonosis/logic/comments";
import { SubmitButton } from "@geonosis/ui/forms";
import { Trans, useLingui } from "@lingui/react/macro";
import {
	useIsMutating,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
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
	const { about, name, text: written } = draft;
	const isSent = useIsMutating({ mutationKey: writeKey(about) }) > 0;
	const { mutate, error } = useMutation({
		...writeCommentMutation(client, useQueryClient(), { about, shownBy }),
		onSuccess: onClose,
	});
	return (
		<CommentComposer
			name={t`Comment on “${name}”`}
			label={t`Comment for the next agent`}
			text={written}
			isSent={isSent}
			error={error}
			onWrite={(text) => write({ ...draft, text })}
			onSend={(text) => mutate({ ...draft, text })}
			onClose={onClose}
		>
			<SubmitButton variant="outline" size="sm" pending={isSent}>
				<Trans>Comment</Trans>
			</SubmitButton>
		</CommentComposer>
	);
}
