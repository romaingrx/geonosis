import type { NewGoal } from "@geonosis/api/types";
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

export const goalNumberSchema = numberInUrl(zGetGoalPath.shape.number);

export const horizons = zHorizon.options;

/** What a person fills in. The ids and the revisions of the criteria follow
 *  from their place. */
export const newGoalSchema = z
	.object({
		product: startsEmpty(zNewGoal.shape.product),
		outcome: startsEmpty(zGoalText.shape.outcome),
		why: startsEmpty(zGoalText.shape.why),
		interface: zGoalText.shape.interface.nullable(),
		horizon: startsEmpty(zHorizon),
		criteria: z
			.array(
				z.object({
					text: startsEmpty(zCriterion.shape.text),
					check: startsEmpty(zCriterion.shape.check),
				}),
			)
			.min(1),
	})
	.transform(
		({ product, criteria, interface: promised, ...words }): NewGoal => ({
			product,
			text: {
				...words,
				interface: promised ?? "",
				criteria: criteria.map((criterion, index) => ({
					...criterion,
					id: String(index + 1),
					revision: 1,
				})),
			},
		}),
	);

export type NewGoalFields = z.input<typeof newGoalSchema>;
