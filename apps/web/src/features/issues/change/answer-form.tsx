import type { Client } from "@geonosis/api/client";
import {
	answerDecisionMutation,
	answerReasonSchema,
	type Decision,
	needsReason,
} from "@geonosis/logic/issues";
import { Button } from "@geonosis/ui/button";
import { useConfirm } from "@geonosis/ui/components/confirm-dialog";
import { inlineMarkdownText } from "@geonosis/ui/components/markdown";
import { ErrorText, Form, TextareaField, useZodForm } from "@geonosis/ui/forms";
import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { saveErrorText } from "../../../components/save-error-text";
import { useOptionLabel } from "./use-option-label";

interface AnswerFormProps {
	client: Client;
	issue: number;
	decision: Decision;
	draft: string | null;
	onDraft: (reason: string | null) => void;
}

export function AnswerForm({
	client,
	issue,
	decision: { id, subject, version, question, options },
	draft,
	onDraft,
}: AnswerFormProps) {
	const { t } = useLingui();
	const confirm = useConfirm();
	const optionLabel = useOptionLabel();
	const isAlwaysAsked = options.every((option) =>
		needsReason(subject.kind, option),
	);
	const [isOpened, setIsOpened] = useState(false);
	const isReasonShown = isAlwaysAsked || isOpened || draft !== null;
	const form = useZodForm(answerReasonSchema, { reason: draft });
	const { mutate, error, isPending, isSuccess } = useMutation({
		...answerDecisionMutation(client, useQueryClient(), issue),
		onError: (_, { answer: { reason } }) => onDraft(reason),
	});
	const isSent = isPending || isSuccess;
	const send = async (option: string, reason: string | null) => {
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
	};
	const answer = (option: string) => {
		if (
			form.getValues("reason") === null &&
			!needsReason(subject.kind, option)
		) {
			return send(option, null);
		}
		setIsOpened(true);
		return form.handleSubmit(({ reason }) => send(option, reason))();
	};
	return (
		<Form {...form}>
			<form
				noValidate
				aria-label={inlineMarkdownText(question)}
				className="flex flex-col gap-3 px-3 pt-1 pb-3 sm:pl-7.5"
				onChange={() => onDraft(form.getValues("reason"))}
			>
				{isReasonShown ? (
					<TextareaField<{ reason: string | null }>
						name="reason"
						label={t`Reason`}
						hideLabel
						placeholder={t`Say why`}
						readOnly={isSent}
						// oxlint-disable-next-line jsx-a11y/no-autofocus -- a person just asked for this field.
						autoFocus={isOpened}
						className="border-transparent bg-well"
					/>
				) : null}
				{error === null ? null : <ErrorText>{saveErrorText(error)}</ErrorText>}
				<div className="flex flex-wrap gap-2">
					{options.map((option, index) => (
						<Button
							key={option}
							type="button"
							variant={index === 0 ? "default" : "outline"}
							disabled={isSent}
							focusableWhenDisabled
							onClick={() => void answer(option)}
						>
							{optionLabel(option)}
						</Button>
					))}
					{isReasonShown || isSent ? null : (
						<Button
							type="button"
							variant="ghost"
							className="text-muted-foreground"
							onClick={() => setIsOpened(true)}
						>
							{t`Add a reason`}
						</Button>
					)}
				</div>
			</form>
		</Form>
	);
}
