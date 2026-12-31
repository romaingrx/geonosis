export type { Goal, Horizon, NewGoal } from "@geonosis/api/types";
export { createGoalMutation } from "./mutations";
export { goalQueryOptions } from "./queries";
export {
	goalNumberSchema,
	horizons,
	type NewGoalFields,
	newGoalSchema,
} from "./schema";
