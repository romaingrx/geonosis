import { saveVersionMutation } from "@geonosis/logic/documents";
import {
	type Goal,
	type GoalText,
	type GoalTextFields,
	goalBase,
	goalKeys,
	goalTextFields,
	goalTextSchema,
	needsNewYes,
} from "@geonosis/logic/goals";
import { Button } from "@geonosis/ui/button";
import { Text } from "@geonosis/ui/components/text";
import {
	ErrorText,
	Form,
	SubmitButton,
	useConfirmDiscard,
	useZodForm,
	WatchedFields,
} from "@geonosis/ui/forms";
import { DetailBody, DetailHeader } from "@geonosis/ui/patterns/detail-layout";
import { Trans, useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { catalog } from "../../commands/catalog";
import { useDetailCommands } from "../../commands/use-detail-commands";
import { saveErrorText } from "../../components/save-error-text";
import { useApiClient } from "../../use-api-client";
import { NewerVersion } from "../documents/embeds";
import { GoalComparison } from "./goal-comparison";
import { GoalFields, type GoalTextField } from "./goal-fields";
import { GoalProperties } from "./goal-properties";

const SCOPE = catalog.scope("goals.edit", {
	namespace: "goals.edit",
	context: "entityDetail",
});

interface GoalEditorProps {
	goal: Goal;
	restored: GoalText | undefined;
	focus: GoalTextField;
	onClose: () => void;
}

/** Saves the goal as a whole, because one yes covers all of it. */
export function GoalEditor({
	goal,
	restored,
	focus,
	onClose,
}: GoalEditorProps) {
	const client = useApiClient();
	const { t } = useLingui();
	const confirmDiscard = useConfirmDiscard();
	/** What the person read before they wrote. */
	const [base, setBase] = useState(goal);
	const schema = goalTextSchema(goalBase(base));
	const form = useZodForm(schema, goalTextFields(restored ?? goal.text));
	const { mutate, error, isPending, isSuccess, reset } = useMutation(
		saveVersionMutation(client, useQueryClient(), goal.document, [
			goalKeys.detail(goal.number),
		]),
	);
	const isSent = isPending || isSuccess;
	const isOutdated = goal.edit !== base.edit && !isSent;
	const isDirty = form.formState.isDirty || restored !== undefined;
	const cancel = async () => {
		if (!isDirty || (await confirmDiscard({}))) onClose();
	};
	useDetailCommands(SCOPE, { back: () => void cancel() });
	return (
		<Form {...form} isDirty={restored !== undefined}>
			<DetailBody
				header={<DetailHeader title={t`Edit goal ${goal.number}`} />}
				properties={<GoalProperties goal={goal} />}
			>
				{isOutdated ? (
					<NewerVersion
						document={goal.document}
						number={goal.edit}
						onContinue={() => {
							reset();
							setBase(goal);
						}}
					>
						<GoalComparison before={base.text} after={goal.text} />
					</NewerVersion>
				) : null}
				<form
					noValidate
					className="flex flex-col gap-6"
					onSubmit={(event) =>
						void form.handleSubmit((text) =>
							mutate(
								{ read: base.edit, content: { kind: "goal", content: text } },
								{ onSuccess: onClose },
							),
						)(event)
					}
				>
					<GoalFields focus={focus} />
					{error === null || isOutdated ? null : (
						<ErrorText>{saveErrorText(error)}</ErrorText>
					)}
					<div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t bg-background py-3">
						<SubmitButton pending={isSent} disabled={isOutdated}>
							{t`Save goal`}
						</SubmitButton>
						<Button
							type="button"
							variant="ghost"
							disabled={isSent}
							onClick={() => void cancel()}
						>
							{t`Cancel`}
						</Button>
						<output>
							<WatchedFields<GoalTextFields>>
								{(fields) => {
									const { data: text } = schema.safeParse(fields);
									if (text === undefined || !needsNewYes(base, text))
										return null;
									return (
										<Text as="span" size="caption" tone="muted">
											<Trans>
												{goal.owner} has to say yes again after this change.
											</Trans>
										</Text>
									);
								}}
							</WatchedFields>
						</output>
					</div>
				</form>
			</DetailBody>
		</Form>
	);
}
