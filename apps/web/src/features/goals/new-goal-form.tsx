import {
	createGoalMutation,
	type NewGoal,
	type NewGoalFields,
	newGoalSchema,
} from "@geonosis/logic/goals";
import { LoadMoreButton } from "@geonosis/ui/components/load-more";
import {
	ErrorText,
	Form,
	SelectField,
	SubmitButton,
	useZodForm,
} from "@geonosis/ui/forms";
import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { saveErrorText } from "../../components/save-error-text";
import { useApiClient } from "../../use-api-client";
import { useMappedProducts } from "../maps/embeds";
import { EMPTY_CRITERION, GoalFields } from "./goal-fields";

export function NewGoalForm() {
	const client = useApiClient();
	const { t } = useLingui();
	const navigate = useNavigate();
	const { products, more } = useMappedProducts();
	const { mutate, isPending, isSuccess } = useMutation(
		createGoalMutation(client, useQueryClient()),
	);
	const form = useZodForm(newGoalSchema, {
		product: products.length === 1 ? products[0] : null,
		outcome: null,
		why: null,
		interface: null,
		horizon: null,
		criteria: [EMPTY_CRITERION],
	});
	const save = (goal: NewGoal) =>
		mutate(goal, {
			onSuccess: ({ number }) =>
				void navigate({
					to: "/goals/$number",
					params: { number },
					ignoreBlocker: true,
				}),
			onError: (error) =>
				form.setError("root.serverError", { message: saveErrorText(error) }),
		});
	const failure = form.formState.errors.root?.["serverError"]?.message;
	return (
		<Form {...form}>
			<form
				noValidate
				className="flex max-w-2xl flex-col gap-6"
				onSubmit={(event) => void form.handleSubmit(save)(event)}
			>
				<GoalFields focus="outcome">
					<SelectField<NewGoalFields>
						name="product"
						label={t`Product`}
						options={products.map((product) => ({
							value: product,
							label: product,
						}))}
						description={
							products.length === 0
								? t`Run “geonosis map save” in the repo of a product to choose it here.`
								: undefined
						}
					/>
					<LoadMoreButton {...more} className="self-start" />
				</GoalFields>
				{failure === undefined ? null : <ErrorText>{failure}</ErrorText>}
				<SubmitButton className="self-start" pending={isPending || isSuccess}>
					{t`Save goal`}
				</SubmitButton>
			</form>
		</Form>
	);
}
