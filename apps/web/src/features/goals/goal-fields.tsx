import {
	type GoalTextFields,
	type Horizon,
	horizons,
} from "@geonosis/logic/goals";
import {
	ChipSelectField,
	ComposerChip,
	ComposerChips,
	ComposerErrors,
	MarkdownField,
	RowsField,
	TextareaField,
	useRareChip,
} from "@geonosis/ui/forms";
import { CreateIcon, DateIcon } from "@geonosis/ui/icons";
import { Section } from "@geonosis/ui/patterns/section";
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
	/** The chips that only a new goal has. */
	chips?: ReactNode;
	/** What those chips have to say, under the row. */
	children?: ReactNode;
}

/** The fields of the words of a goal, for a new one and for an edit. */
export function GoalFields({ focus, chips, children }: GoalFieldsProps) {
	const { t, i18n } = useLingui();
	const promised = useRareChip<GoalTextFields>("interface");
	return (
		<>
			<div className="flex flex-col gap-3">
				<TextareaField<GoalTextFields>
					name="outcome"
					label={t`Outcome`}
					hideLabel
					bare
					size="title"
					rows={1}
					placeholder={t`What will be true once this is done?`}
					// oxlint-disable-next-line jsx-a11y/no-autofocus -- a person comes here to write.
					autoFocus={focus === "outcome"}
				/>
				<MarkdownField<GoalTextFields>
					name="why"
					label={t`Why`}
					hideLabel
					bare
					placeholder={t`Why it matters, and what an agent should know…`}
					// oxlint-disable-next-line jsx-a11y/no-autofocus -- a person just clicked on this text.
					autoFocus={focus === "why"}
				/>
				<ComposerChips>
					{chips}
					<ChipSelectField<GoalTextFields, Horizon>
						name="horizon"
						label={t`Roadmap`}
						icon={DateIcon}
						items={horizons}
						getKey={String}
						getLabel={(horizon) => i18n._(HORIZONS[horizon])}
						placeholder={t`Place it on the roadmap…`}
					/>
					{promised.shown ? null : (
						<ComposerChip
							icon={CreateIcon}
							label={t`Interface`}
							value={null}
							onClick={promised.add}
						/>
					)}
				</ComposerChips>
				{children}
				<ComposerErrors<GoalTextFields>
					fields={[{ name: "horizon", label: t`Roadmap` }]}
				/>
			</div>
			<Section title={t`Done when`} size="group">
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
								hideLabel
								bare
								rows={1}
								placeholder={t`What must be true`}
								// oxlint-disable-next-line jsx-a11y/no-autofocus -- a person just clicked on this text.
								autoFocus={focus === `${path}.text`}
							/>
							<TextareaField<GoalTextFields>
								name={`${path}.check`}
								label={t`How to check it`}
								hideLabel
								bare
								rows={1}
								className="text-muted-foreground"
								placeholder={t`How to check it`}
								// oxlint-disable-next-line jsx-a11y/no-autofocus -- a person just clicked on this text.
								autoFocus={focus === `${path}.check`}
							/>
						</>
					)}
				</RowsField>
			</Section>
			{promised.shown ? (
				<Section title={t`Interface`} size="group">
					<MarkdownField<GoalTextFields>
						name="interface"
						label={t`Interface`}
						hideLabel
						bare
						placeholder={t`What others will call or see, such as a command or a route.`}
						// oxlint-disable-next-line jsx-a11y/no-autofocus -- a person just asked for this text.
						autoFocus={focus === "interface" || promised.added}
					/>
				</Section>
			) : null}
		</>
	);
}
