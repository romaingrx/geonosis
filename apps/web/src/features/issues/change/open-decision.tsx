import type { Client } from "@geonosis/api/client";
import {
	answerDecisionMutation,
	answerReasonSchema,
	type Decision,
} from "@geonosis/logic/issues";
import { Button } from "@geonosis/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@geonosis/ui/collapsible";
import { CollapsibleChevron } from "@geonosis/ui/components/collapsible-chevron";
import { useConfirm } from "@geonosis/ui/components/confirm-dialog";
import { Heading } from "@geonosis/ui/components/heading";
import { StatusDot } from "@geonosis/ui/components/status";
import { Text } from "@geonosis/ui/components/text";
import { ErrorText, Form, TextareaField, useZodForm } from "@geonosis/ui/forms";
import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Trans, useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveErrorText } from "../../../components/save-error-text";
import { useOptionLabel } from "./use-option-label";

const ROW = "flex min-h-10 items-center gap-2.5 px-3 py-2";

interface OpenDecisionProps {
	client: Client;
	issue: number;
	decision: Decision;
	asked: string;
	draft: string | null;
	onDraft: (reason: string | null) => void;
	isOpen: boolean;
	/** Left out for the only question, which cannot fold. */
	onOpenChange: ((isOpen: boolean) => void) | undefined;
	/** The person works on this question. */
	onFocus: () => void;
}

export function OpenDecision({
	client,
	issue,
	decision: { id, subject, version, question, options },
	asked,
	draft,
	onDraft,
	isOpen,
	onOpenChange,
	onFocus,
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
	const title = (
		<>
			<StatusDot tone="accent" decorative />
			<span
				className={cn(
					"min-w-0 flex-1 wrap-break-word",
					!isOpen && textVariants({ size: "inherit", weight: "normal" }),
				)}
			>
				{question}
			</span>
		</>
	);
	const waits = (
		<Text
			as="span"
			size="caption"
			tone="muted"
			weight="normal"
			className="shrink-0"
		>
			{draft !== null && !isOpen ? (
				<Trans>Not sent</Trans>
			) : (
				<Trans>Waits for {asked}</Trans>
			)}
		</Text>
	);
	return (
		<Collapsible open={isOpen} onOpenChange={onOpenChange}>
			{onOpenChange ? (
				<Heading size={isOpen ? "section" : "group"}>
					<CollapsibleTrigger
						className={cn(
							ROW,
							"w-full cursor-pointer rounded-md text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
						)}
					>
						{title} {waits}
						<CollapsibleChevron className="text-muted-foreground" />
					</CollapsibleTrigger>
				</Heading>
			) : (
				<header className={ROW}>
					<Heading
						size="section"
						className="flex min-w-0 flex-1 items-center gap-2.5"
					>
						{title}{" "}
					</Heading>
					{waits}
				</header>
			)}
			<CollapsibleContent keepMounted onFocus={onFocus}>
				<Form {...form}>
					<form
						noValidate
						aria-label={question}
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
						{error === null ? null : (
							<ErrorText>{saveErrorText(error)}</ErrorText>
						)}
						<div className="flex flex-wrap gap-2">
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
						</div>
					</form>
				</Form>
			</CollapsibleContent>
		</Collapsible>
	);
}
