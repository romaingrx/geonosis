import type { Client } from "@geonosis/api/client";
import {
	answerDecisionMutation,
	answerReasonSchema,
	type Decision,
} from "@geonosis/logic/issues";
import { Button } from "@geonosis/ui/button";
import { useConfirm } from "@geonosis/ui/components/confirm-dialog";
import { inlineMarkdownText } from "@geonosis/ui/components/markdown";
import { Text } from "@geonosis/ui/components/text";
import { ErrorText, Form, TextareaField, useZodForm } from "@geonosis/ui/forms";
import { Plural, useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveErrorText } from "../../../components/save-error-text";
import { useOptionLabel } from "./use-option-label";

interface AnswerFormProps {
	client: Client;
	issue: number;
	decision: Decision;
	draft: string | null;
	onDraft: (reason: string | null) => void;
	openComments: number;
}

export function AnswerForm({
	client,
	issue,
	decision: { id, subject, version, question, options },
	draft,
	onDraft,
	openComments,
}: AnswerFormProps) {
	const { t } = useLingui();
	const confirm = useConfirm();
	const optionLabel = useOptionLabel();
	const form = useZodForm(answerReasonSchema, { reason: draft });
	const { mutate, error, isPending, isSuccess } = useMutation({
		...answerDecisionMutation(client, useQueryClient(), issue),
		onError: (_, { answer: { reason } }) => onDraft(reason),
	});
	const isSent = isPending || isSuccess;
	const answer = (option: string) =>
		form.handleSubmit(async ({ reason }) => {
			const isSure =
				subject.kind !== "goal" ||
				option !== "no" ||
				(await confirm({
					title: t`Say no to this goal?`,
					description: t`This issue then stops. A new goal needs a new issue.`,
					confirmLabel: t`Say no`,
				}));
			if (isSure) {
				onDraft(null);
				mutate({ decision: id, answer: { version, option, reason } });
			}
		});
	return (
		<Form {...form}>
			<form
				noValidate
				aria-label={inlineMarkdownText(question)}
				className="flex flex-col gap-3 px-3 pt-1 pb-3 sm:pl-7.5"
				onChange={() => onDraft(form.getValues("reason"))}
			>
				<TextareaField<{ reason: string | null }>
					name="reason"
					label={t`Reason`}
					hideLabel
					placeholder={t`Say why`}
					readOnly={isSent}
					className="border-transparent bg-well"
				/>
				{error === null ? null : <ErrorText>{saveErrorText(error)}</ErrorText>}
				<div className="flex flex-wrap items-center gap-2">
					{options.map((option, index) => (
						<Button
							key={option}
							type="button"
							variant={index === 0 ? "default" : "outline"}
							disabled={isSent}
							focusableWhenDisabled
							onClick={() => void answer(option)()}
						>
							{optionLabel(option)}
						</Button>
					))}
					{openComments === 0 ? null : (
						<Text as="span" size="caption" tone="muted">
							<Plural
								value={openComments}
								one="# open comment"
								other="# open comments"
							/>
						</Text>
					)}
				</div>
			</form>
		</Form>
	);
}
