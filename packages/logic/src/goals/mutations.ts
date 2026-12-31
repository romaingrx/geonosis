import type { Client } from "@geonosis/api/client";
import { createGoal } from "@geonosis/api/sdk";
import type { Goal, NewGoal } from "@geonosis/api/types";
import { zCreateGoalResponse } from "@geonosis/api/zod";
import type { QueryClient } from "@tanstack/react-query";
import { unwrapSdk } from "../clients";
import { buildEntityMutation } from "../mutations";
import { goalKeys } from "./keys";

export function createGoalMutation(client: Client, queryClient: QueryClient) {
	return buildEntityMutation<Goal, NewGoal>(queryClient, {
		mutationFn: (body) =>
			unwrapSdk(createGoal({ client, body }), zCreateGoalResponse),
		cacheUpdate: (goal) =>
			queryClient.setQueryData(goalKeys.detail(goal.number), goal),
	});
}
