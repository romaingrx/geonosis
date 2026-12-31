import {
	answerReasonSchema,
	type Decision,
	type NewAnswer,
} from "@geonosis/logic/issues";
import { Button } from "@geonosis/ui/button";
import { useConfirm } from "@geonosis/ui/components/confirm-dialog";
import { StatusDot } from "@geonosis/ui/components/status";
import { ErrorText, Form, TextareaField, useZodForm } from "@geonosis/ui/forms";
import { Trans, useLingui } from "@lingui/react/macro";
import { FactRow } from "../../../components/fact-list";
import { saveErrorText } from "../../../components/save-error-text";
import { useOptionLabel } from "./use-option-label";

interface OpenDecisionProps {
	decision: Decision;
	/** Who has to answer. */
	asked: string;
	/** Only the first question has the main button of the page. */
	isMain: boolean;
	isPending: boolean;
	/** Why the last answer to this question was not saved. */
	error: Error | null;
	onWrite: (reason: string | null) => void;
	onAnswer: (answer: NewAnswer) => void;
}

/** A question with a button for each of its options. */
export function OpenDecision({
	decision: { subject, version, question, options },
	asked,
	isMain,
	isPending,
	error,
	onWrite,
	onAnswer,
}: OpenDecisionProps) {
	const { t } = useLingui();
	const confirm = useConfirm();
	const optionLabel = useOptionLabel();
	const form = useZodForm(answerReasonSchema, { reason: null });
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
			if (isSure) onAnswer({ version, option, reason });
		});
	return (
		<FactRow
			mark={<StatusDot tone="accent" decorative />}
			meta={<Trans>Waits for {asked}</Trans>}
		>
			<strong>{question}</strong>
			<Form {...form}>
				<form
					noValidate
					aria-label={question}
					className="mt-3 flex max-w-2xl flex-col gap-3"
					onChange={() => onWrite(form.getValues("reason"))}
				>
					<TextareaField<{ reason: string | null }>
						name="reason"
						label={t`Reason`}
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
								disabled={isPending}
								focusableWhenDisabled
								onClick={() => void answer(option)()}
							>
								{optionLabel(option)}
							</Button>
						))}
					</div>
				</form>
			</Form>
		</FactRow>
	);
}
