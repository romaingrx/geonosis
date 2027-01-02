import type { GoalText, NewGoal } from "@geonosis/api/types";
import {
	zCriterion,
	zGetGoalPath,
	zGoalText,
	zHorizon,
	zNewGoal,
} from "@geonosis/api/zod";
import { z } from "zod";
import { startsEmpty } from "../forms";
import { numberInUrl } from "../lib/number-in-url";
import { type GoalBase, NOTHING_BEFORE, reviseCriteria } from "./text";

export const goalNumberSchema = numberInUrl(zGetGoalPath.shape.number);

export const horizons = zHorizon.options;

const textFields = z.object({
	outcome: startsEmpty(zGoalText.shape.outcome),
	why: startsEmpty(zGoalText.shape.why),
	interface: zGoalText.shape.interface.nullable(),
	horizon: startsEmpty(zHorizon),
	criteria: z
		.array(
			z.object({
				/** Null in a new one. React Hook Form takes `id` for itself. */
				criterion: zCriterion.shape.id.nullable(),
				text: startsEmpty(zCriterion.shape.text),
				check: startsEmpty(zCriterion.shape.check),
			}),
		)
		.min(1),
});

export type GoalTextFields = z.input<typeof textFields>;

/** The ids and the revisions of the criteria follow from the words before. */
const toText = (
	{ criteria, interface: promised, ...words }: z.output<typeof textFields>,
	before: GoalBase,
): GoalText => ({
	...words,
	interface: promised ?? "",
	criteria: reviseCriteria(
		criteria.map(({ criterion, ...one }) => ({ ...one, id: criterion })),
		before,
	),
});

/** What a person changes in the goal that they read. */
export const goalTextSchema = (before: GoalBase) =>
	textFields.transform((fields) => toText(fields, before));

export const goalTextFields = ({
	criteria,
	interface: promised,
	...words
}: GoalText): GoalTextFields => ({
	...words,
	interface: promised === "" ? null : promised,
	criteria: criteria.map(({ id, text, check }) => ({
		criterion: id,
		text,
		check,
	})),
});

export interface GoalToSave {
	goal: NewGoal;
	/** Its first issue opens with it. */
	opensIssue: boolean;
}

/** What a person fills in for a new goal. */
export const newGoalSchema = textFields
	.extend({
		product: startsEmpty(zNewGoal.shape.product),
		opensIssue: z.boolean(),
	})
	.transform(({ product, opensIssue, ...fields }): GoalToSave => ({
		goal: { product, text: toText(fields, NOTHING_BEFORE) },
		opensIssue,
	}));

export type NewGoalFields = z.input<typeof newGoalSchema>;
