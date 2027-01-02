import {
	messageTextSchema,
	writeMessageMutation,
} from "@geonosis/logic/conversations";
import {
	MessageComposer,
	ErrorText,
	Form,
	SubmitIconButton,
	useZodForm,
} from "@geonosis/ui/forms";
import { SendIcon } from "@geonosis/ui/icons";
import { Trans, useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveErrorText } from "../../../components/save-error-text";
import { useApiClient } from "../../../use-api-client";

/** A message that a person writes. It outlives the panel that shows it. */
export function useMessageForm(run: string) {
	const form = useZodForm(messageTextSchema, { text: null });
	const sending = useMutation(
		writeMessageMutation(useApiClient(), useQueryClient(), run),
	);
	const submit = form.handleSubmit(({ text }) => {
		// The same words after a failure are the same message: core may have it.
		const failed = sending.isError ? sending.variables : undefined;
		const id = failed?.text === text ? failed.id : crypto.randomUUID();
		sending.mutate({ id, text }, { onSuccess: () => form.reset() });
	});
	return { form, sending, submit, isDirty: form.formState.isDirty };
}

interface MessageFormProps {
	message: ReturnType<typeof useMessageForm>;
}

export function MessageForm({
	message: { form, sending, submit },
}: MessageFormProps) {
	const { t } = useLingui();
	const { error, isPending } = sending;
	return (
		<Form {...form} navigationGuard={false}>
			<form
				noValidate
				aria-label={t`Write to the agent`}
				onSubmit={(event) => void submit(event)}
			>
				<MessageComposer<{ text: string | null }>
					name="text"
					label={t`Message`}
					placeholder={t`Write to the agent`}
					readOnly={isPending}
					hint={<Trans>Steers this run, approves nothing</Trans>}
					problem={
						error === null ? null : (
							<ErrorText>{saveErrorText(error)}</ErrorText>
						)
					}
					action={
						<SubmitIconButton
							label={t`Send`}
							pending={isPending}
							className="rounded-full"
						>
							<SendIcon />
						</SubmitIconButton>
					}
				/>
			</form>
		</Form>
	);
}
