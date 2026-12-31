import type { Client } from "@geonosis/api/client";
import {
	createGoalMutation,
	horizons,
	type NewGoal,
	type NewGoalFields,
	newGoalSchema,
} from "@geonosis/logic/goals";
import { LoadMoreButton } from "@geonosis/ui/components/load-more";
import {
	ErrorText,
	Form,
	LabeledField,
	RowsField,
	SelectField,
	SubmitButton,
	TextareaField,
	useZodForm,
} from "@geonosis/ui/forms";
import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { saveErrorText } from "../../components/save-error-text";
import { useMappedProducts } from "../maps/use-mapped-products";
import { HORIZONS } from "./horizons";

const EMPTY_CRITERION: NewGoalFields["criteria"][number] = {
	text: null,
	check: null,
};

export function NewGoalForm({ client }: { client: Client }) {
	const { t, i18n } = useLingui();
	const navigate = useNavigate();
	const { products, more } = useMappedProducts(client);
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
				<LabeledField<NewGoalFields>
					name="outcome"
					label={t`Outcome`}
					description={t`What is true once it is done.`}
					autoComplete="off"
					// oxlint-disable-next-line jsx-a11y/no-autofocus -- a person comes here to write the goal.
					autoFocus
				/>
				<TextareaField<NewGoalFields> name="why" label={t`Why`} />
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
				<SelectField<NewGoalFields>
					name="horizon"
					label={t`Roadmap`}
					options={horizons.map((horizon) => ({
						value: horizon,
						label: i18n._(HORIZONS[horizon]),
					}))}
				/>
				<TextareaField<NewGoalFields>
					name="interface"
					label={t`Interface (optional)`}
					description={t`What others will call or see, such as a command or a route.`}
				/>
				<RowsField<NewGoalFields, "criteria">
					name="criteria"
					rowLabel={(position) => t`Criterion ${position}`}
					addLabel={t`Add a criterion`}
					removeLabel={(position) => t`Remove criterion ${position}`}
					emptyRow={EMPTY_CRITERION}
				>
					{(path) => (
						<>
							<TextareaField<NewGoalFields>
								name={`${path}.text`}
								label={t`What must be true`}
							/>
							<TextareaField<NewGoalFields>
								name={`${path}.check`}
								label={t`How to check it`}
							/>
						</>
					)}
				</RowsField>
				{failure === undefined ? null : <ErrorText>{failure}</ErrorText>}
				<SubmitButton className="self-start" pending={isPending || isSuccess}>
					{t`Save goal`}
				</SubmitButton>
			</form>
		</Form>
	);
}
