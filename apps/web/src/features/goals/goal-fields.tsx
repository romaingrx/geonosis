import { type GoalTextFields, horizons } from "@geonosis/logic/goals";
import {
	LabeledField,
	MarkdownField,
	RowsField,
	SelectField,
	TextareaField,
} from "@geonosis/ui/forms";
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { HORIZONS } from "./horizons";

export const EMPTY_CRITERION: GoalTextFields["criteria"][number] = {
	criterion: null,
	text: null,
	check: null,
};

/** A text of a goal that a person can start to write in. */
export type GoalTextField =
	| "outcome"
	| "why"
	| "interface"
	| `criteria.${number}.${"text" | "check"}`;

interface GoalFieldsProps {
	/** The field that gets the focus. */
	focus: GoalTextField;
	/** What only a new goal asks for. */
	children?: ReactNode;
}

/** The fields of the words of a goal, for a new one and for an edit. */
export function GoalFields({ focus, children }: GoalFieldsProps) {
	const { t, i18n } = useLingui();
	return (
		<>
			<LabeledField<GoalTextFields>
				name="outcome"
				label={t`Outcome`}
				description={t`What is true once it is done.`}
				autoComplete="off"
				// oxlint-disable-next-line jsx-a11y/no-autofocus -- a person comes here to write.
				autoFocus={focus === "outcome"}
			/>
			<MarkdownField<GoalTextFields>
				name="why"
				label={t`Why`}
				// oxlint-disable-next-line jsx-a11y/no-autofocus -- a person just clicked on this text.
				autoFocus={focus === "why"}
			/>
			{children}
			<SelectField<GoalTextFields>
				name="horizon"
				label={t`Roadmap`}
				options={horizons.map((horizon) => ({
					value: horizon,
					label: i18n._(HORIZONS[horizon]),
				}))}
			/>
			<MarkdownField<GoalTextFields>
				name="interface"
				label={t`Interface (optional)`}
				description={t`What others will call or see, such as a command or a route.`}
				// oxlint-disable-next-line jsx-a11y/no-autofocus -- a person just clicked on this text.
				autoFocus={focus === "interface"}
			/>
			<RowsField<GoalTextFields, "criteria">
				name="criteria"
				rowLabel={(position) => t`Criterion ${position}`}
				addLabel={t`Add a criterion`}
				removeLabel={(position) => t`Remove criterion ${position}`}
				emptyRow={EMPTY_CRITERION}
			>
				{(path) => (
					<>
						<TextareaField<GoalTextFields>
							name={`${path}.text`}
							label={t`What must be true`}
							// oxlint-disable-next-line jsx-a11y/no-autofocus -- a person just clicked on this text.
							autoFocus={focus === `${path}.text`}
						/>
						<TextareaField<GoalTextFields>
							name={`${path}.check`}
							label={t`How to check it`}
							// oxlint-disable-next-line jsx-a11y/no-autofocus -- a person just clicked on this text.
							autoFocus={focus === `${path}.check`}
						/>
					</>
				)}
			</RowsField>
		</>
	);
}
