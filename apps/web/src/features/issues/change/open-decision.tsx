import type { Client } from "@geonosis/api/client";
import {
	answerDecisionMutation,
	answerReasonSchema,
	type Decision,
} from "@geonosis/logic/issues";
import { Button } from "@geonosis/ui/button";
import { useConfirm } from "@geonosis/ui/components/confirm-dialog";
import { Heading } from "@geonosis/ui/components/heading";
import { StatusDot } from "@geonosis/ui/components/status";
import { Text } from "@geonosis/ui/components/text";
import { ErrorText, Form, TextareaField, useZodForm } from "@geonosis/ui/forms";
import { Trans, useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveErrorText } from "../../../components/save-error-text";
import { useOptionLabel } from "./use-option-label";

interface OpenDecisionProps {
	client: Client;
	issue: number;
	decision: Decision;
	asked: string;
	isMain: boolean;
	draft: string | null;
	onDraft: (reason: string | null) => void;
}

export function OpenDecision({
	client,
	issue,
	decision: { id, subject, version, question, options },
	asked,
	isMain,
	draft,
	onDraft,
}: OpenDecisionProps) {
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
		<section className="flex flex-col gap-4 rounded-lg border bg-card p-4">
			<header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
				<Heading size="section" className="flex items-center gap-2">
					<StatusDot tone="accent" decorative />
					{question}
				</Heading>
				<Text as="span" size="caption" tone="muted">
					<Trans>Waits for {asked}</Trans>
				</Text>
			</header>
			<Form {...form}>
				<form
					noValidate
					aria-label={question}
					className="flex flex-col gap-3"
					onChange={() => onDraft(form.getValues("reason"))}
				>
					<TextareaField<{ reason: string | null }>
						name="reason"
						label={t`Reason`}
						readOnly={isSent}
					/>
					{error === null ? null : (
						<ErrorText>{saveErrorText(error)}</ErrorText>
					)}
					<div className="flex flex-wrap gap-2">
						{options.map((option, index) => (
							<Button
								key={option}
								type="button"
								variant={isMain && index === 0 ? "default" : "outline"}
								disabled={isSent}
								focusableWhenDisabled
								onClick={() => void answer(option)()}
							>
								{optionLabel(option)}
							</Button>
						))}
					</div>
				</form>
			</Form>
		</section>
	);
}
