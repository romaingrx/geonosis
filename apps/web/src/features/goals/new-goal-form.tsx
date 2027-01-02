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
	ChipSelectField,
	SubmitButton,
	useZodForm,
} from "@geonosis/ui/forms";
import { MapIcon } from "@geonosis/ui/icons";
import { Text } from "@geonosis/ui/components/text";
import { Switch } from "@geonosis/ui/switch";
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
				className="mx-auto flex max-w-2xl flex-col gap-8 md:pt-8"
				onSubmit={(event) => void form.handleSubmit(save)(event)}
			>
				<GoalFields focus="outcome">
					<ChipSelectField<NewGoalFields, string>
						name="product"
						label={t`Product`}
						icon={MapIcon}
						items={products}
						getKey={String}
						getLabel={String}
						placeholder={t`Choose a product…`}
					/>
					<LoadMoreButton {...more} className="self-start" />
				</GoalFields>
				{failure === undefined ? null : <ErrorText>{failure}</ErrorText>}
				<div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t bg-background py-3">
					<label className="flex items-center gap-2.5">
						<Switch defaultChecked />
						<Text as="span" tone="muted">{t`Start the first issue`}</Text>
					</label>
					<SubmitButton pending={isPending || isSuccess}>
						{t`Save goal`}
					</SubmitButton>
				</div>
			</form>
		</Form>
	);
}
