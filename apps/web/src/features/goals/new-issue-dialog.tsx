import { applyErrorToForm } from "@geonosis/logic/forms";
import type { Goal } from "@geonosis/logic/goals";
import { newIssueTitleSchema, openIssueMutation } from "@geonosis/logic/issues";
import { ComposerTitleField, FormDialog, useZodForm } from "@geonosis/ui/forms";
import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { saveErrorText } from "../../components/save-error-text";
import { useApiClient } from "../../use-api-client";

interface NewIssueDialogProps {
	/** What the issue is for. */
	goal: Goal;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function NewIssueDialog({
	goal,
	open,
	onOpenChange,
}: NewIssueDialogProps) {
	const client = useApiClient();
	const { t } = useLingui();
	const navigate = useNavigate();
	const { mutate, isPending, isSuccess } = useMutation(
		openIssueMutation(client, useQueryClient()),
	);
	const form = useZodForm(newIssueTitleSchema, { title: null });
	return (
		<FormDialog
			open={open}
			onOpenChange={(next) => {
				form.reset();
				onOpenChange(next);
			}}
			title={t`New issue`}
			surface="composer"
			form={form}
			pending={isPending || isSuccess}
			submitLabel={t`Open issue`}
			onSubmit={({ title }) =>
				mutate(
					{ title, product: goal.product, goal: goal.number },
					{
						onSuccess: ({ number }) =>
							void navigate({
								to: "/issues/$number",
								params: { number },
								ignoreBlocker: true,
							}),
						onError: (error) => {
							if (applyErrorToForm(error, form, { invalid_title: "title" }))
								return;
							form.setError("root.serverError", {
								message: saveErrorText(error),
							});
						},
					},
				)
			}
		>
			<ComposerTitleField name="title" placeholder={t`Title of the issue`} />
		</FormDialog>
	);
}
