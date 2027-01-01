import {
	commentTextSchema,
	writeCommentMutation,
} from "@geonosis/logic/issues";
import { Button } from "@geonosis/ui/button";
import {
	ErrorText,
	Form,
	SubmitButton,
	TextareaField,
	useZodForm,
} from "@geonosis/ui/forms";
import { Trans, useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveErrorText } from "../../../components/save-error-text";
import { useApiClient } from "../../../use-api-client";
import type { CommentDraft, Comments } from "./use-comments";

interface CommentFormProps {
	comments: Comments;
	draft: CommentDraft;
	onClose: () => void;
}

export function CommentForm({
	comments: { issue, write },
	draft,
	onClose,
}: CommentFormProps) {
	const client = useApiClient();
	const { t } = useLingui();
	const { about, name } = draft;
	const form = useZodForm(commentTextSchema, { text: draft.text });
	const { mutate, error, isPending } = useMutation({
		...writeCommentMutation(client, useQueryClient(), issue),
		onSuccess: onClose,
	});
	return (
		<Form {...form}>
			<form
				noValidate
				aria-label={t`Comment on “${name}”`}
				className="flex flex-col gap-2 pt-2"
				onChange={() =>
					write({ about, name, text: form.getValues("text") ?? "" })
				}
				onSubmit={(event) =>
					void form.handleSubmit(({ text }) => mutate({ about, text }))(event)
				}
			>
				<TextareaField<{ text: string | null }>
					name="text"
					label={t`Comment for the next agent`}
					hideLabel
					placeholder={t`Comment for the next agent`}
					// oxlint-disable-next-line jsx-a11y/no-autofocus -- The form opens to write in it.
					autoFocus
					readOnly={isPending}
					className="border-transparent bg-well"
				/>
				{error === null ? null : <ErrorText>{saveErrorText(error)}</ErrorText>}
				<div className="flex flex-wrap gap-2">
					<SubmitButton variant="outline" size="sm" pending={isPending}>
						<Trans>Comment</Trans>
					</SubmitButton>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={isPending}
						focusableWhenDisabled
						onClick={onClose}
					>
						<Trans>Cancel</Trans>
					</Button>
				</div>
			</form>
		</Form>
	);
}
