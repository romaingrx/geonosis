import {
	createGoalMutation,
	type GoalToSave,
	type NewGoalFields,
	newGoalSchema,
} from "@geonosis/logic/goals";
import { openIssueWithGoalMutation } from "@geonosis/logic/issues";
import { LoadMoreButton } from "@geonosis/ui/components/load-more";
import { Text } from "@geonosis/ui/components/text";
import {
	ChipSelectField,
	ComposerErrors,
	ErrorText,
	Form,
	SubmitButton,
	SwitchField,
	useZodForm,
} from "@geonosis/ui/forms";
import { MapIcon } from "@geonosis/ui/icons";
import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { saveErrorText } from "../../components/save-error-text";
import { useApiClient } from "../../use-api-client";
import { useMappedProducts } from "../maps/embeds";
import { EMPTY_CRITERION, GoalFields } from "./goal-fields";

export function NewGoalForm() {
	const client = useApiClient();
	const queryClient = useQueryClient();
	const { t } = useLingui();
	const navigate = useNavigate();
	const { products, more } = useMappedProducts();
	const alone = useMutation(createGoalMutation(client, queryClient));
	const withIssue = useMutation(openIssueWithGoalMutation(client, queryClient));
	const form = useZodForm(newGoalSchema, {
		product: products.length === 1 ? products[0] : null,
		outcome: null,
		why: null,
		interface: null,
		horizon: null,
		criteria: [EMPTY_CRITERION],
		opensIssue: true,
	});
	const onError = (error: Error) =>
		form.setError("root.serverError", { message: saveErrorText(error) });
	const save = ({ goal, opensIssue }: GoalToSave) => {
		if (opensIssue) {
			withIssue.mutate(
				{ product: goal.product, goal: goal.text },
				{
					onSuccess: ({ number }) =>
						void navigate({
							to: "/issues/$number",
							params: { number },
							ignoreBlocker: true,
						}),
					onError,
				},
			);
			return;
		}
		alone.mutate(goal, {
			onSuccess: ({ number }) =>
				void navigate({
					to: "/goals/$number",
					params: { number },
					ignoreBlocker: true,
				}),
			onError,
		});
	};
	const isSent = [alone, withIssue].some(
		({ isPending, isSuccess }) => isPending || isSuccess,
	);
	const failure = form.formState.errors.root?.["serverError"]?.message;
	return (
		<Form {...form}>
			<form
				noValidate
				className="mx-auto flex max-w-2xl flex-col gap-8 md:pt-8"
				onSubmit={(event) => void form.handleSubmit(save)(event)}
			>
				<GoalFields
					focus="outcome"
					chips={
						<ChipSelectField<NewGoalFields, string>
							name="product"
							label={t`Product`}
							icon={MapIcon}
							items={products}
							getKey={String}
							getLabel={String}
							placeholder={t`Choose a product…`}
						/>
					}
				>
					{products.length === 0 ? (
						<Text as="p" tone="muted">
							{t`Run “geonosis map save” in the repo of a product to choose it here.`}
						</Text>
					) : null}
					<LoadMoreButton {...more} className="self-start" />
					<ComposerErrors<NewGoalFields>
						fields={[{ name: "product", label: t`Product` }]}
					/>
				</GoalFields>
				{failure === undefined ? null : <ErrorText>{failure}</ErrorText>}
				<div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t bg-background py-3">
					<SwitchField<NewGoalFields>
						name="opensIssue"
						label={t`Open the first issue`}
					/>
					<SubmitButton pending={isSent}>{t`Save goal`}</SubmitButton>
				</div>
			</form>
		</Form>
	);
}
