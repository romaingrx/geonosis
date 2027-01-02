import type { Comment } from "@geonosis/logic/comments";
import {
	answerDecisionMutation,
	answerReasonSchema,
	type Decision,
	needsReason,
} from "@geonosis/logic/issues";
import { Button } from "@geonosis/ui/button";
import { useConfirm } from "@geonosis/ui/components/confirm-dialog";
import { inlineMarkdownText } from "@geonosis/ui/components/markdown";
import { Text } from "@geonosis/ui/components/text";
import { ErrorText, Form, TextareaField, useZodForm } from "@geonosis/ui/forms";
import { Plural, useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { saveErrorText } from "../../../components/save-error-text";
import { useApiClient } from "../../../use-api-client";
import { useOptionLabel } from "./use-option-label";

interface AnswerFormProps {
	issue: number;
	decision: Decision;
	draft: string | null;
	comments: ReadonlyArray<Comment>;
	/** Whether a person may still have the question before this one in mind. */
	isReplacement: boolean;
	onKeep: (reason: string | null) => void;
	onDrop: () => void;
}

export function AnswerForm({
	issue,
	decision: { id, subject, version, question, options },
	draft,
	comments,
	isReplacement,
	onKeep,
	onDrop,
}: AnswerFormProps) {
	const client = useApiClient();
	const { t } = useLingui();
	const confirm = useConfirm();
	const optionLabel = useOptionLabel();
	const isAlwaysAsked = options.every((option) =>
		needsReason(subject.kind, option),
	);
	const [isOpened, setIsOpened] = useState(draft !== null);
	const isReasonShown = isAlwaysAsked || isOpened;
	const form = useZodForm(answerReasonSchema, { reason: draft });
	const { mutate, error, isPending, isSuccess } = useMutation({
		...answerDecisionMutation(client, useQueryClient(), issue),
		onSuccess: onDrop,
		onError: (_, { answer: { reason } }) => onKeep(reason),
	});
	const isSent = isPending || isSuccess;
	const openComments = comments.filter(({ resolved }) => !resolved).length;
	const isSure = async (option: string) => {
		if (subject.kind === "goal" && option === "no") {
			return confirm({
				title: t`Say no to this goal?`,
				description: t`This issue then stops. A new goal needs a new issue.`,
				confirmLabel: t`Say no`,
			});
		}
		if (isReplacement && !needsReason(subject.kind, option)) {
			return confirm({
				title: t`Say yes to the new version?`,
				description: t`This question changed while this page was open.`,
				confirmLabel: t`Say yes`,
			});
		}
		return true;
	};
	const send = async (option: string, reason: string | null) => {
		if (await isSure(option)) {
			mutate({ decision: id, answer: { version, option, reason } });
		}
	};
	const answer = (option: string) => {
		if (
			form.getValues("reason") === null &&
			!needsReason(subject.kind, option)
		) {
			form.clearErrors("reason");
			return send(option, null);
		}
		setIsOpened(true);
		return form.handleSubmit(({ reason }) => send(option, reason))();
	};
	return (
		<Form {...form} navigationGuard={false}>
			<form
				noValidate
				aria-label={inlineMarkdownText(question)}
				className="flex flex-col gap-3"
				onChange={() => {
					const reason = form.getValues("reason");
					if (reason === null) onDrop();
					else onKeep(reason);
				}}
			>
				{isReasonShown ? (
					<TextareaField<{ reason: string | null }>
						name="reason"
						label={t`Reason`}
						hideLabel
						placeholder={t`Say why`}
						readOnly={isSent}
						// oxlint-disable-next-line jsx-a11y/no-autofocus -- a person just asked for this field.
						autoFocus={isOpened && draft === null}
						className="border-transparent bg-well"
					/>
				) : null}
				{error === null ? null : <ErrorText>{saveErrorText(error)}</ErrorText>}
				<div className="flex flex-wrap items-center gap-2">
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
