export type {
	Goal,
	GoalSummary,
	GoalText,
	Horizon,
	NewGoal,
} from "@geonosis/api/types";
export { goalKeys } from "./keys";
export { createGoalMutation } from "./mutations";
export { goalListQueryOptions, goalQueryOptions } from "./queries";
export {
	type GoalTextFields,
	type GoalToSave,
	goalNumberSchema,
	goalTextFields,
	goalTextSchema,
	horizons,
	type NewGoalFields,
	newGoalSchema,
} from "./schema";
export {
	compareCriteria,
	type CriterionDifference,
	type GoalBase,
	goalBase,
	needsNewYes,
	type CriterionPair,
	pairCriteria,
} from "./text";
