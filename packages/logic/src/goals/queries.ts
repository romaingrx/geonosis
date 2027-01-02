import type { Client } from "@geonosis/api/client";
import { getGoal, listGoals } from "@geonosis/api/sdk";
import { zGetGoalResponse, zListGoalsResponse } from "@geonosis/api/zod";
import { SAVED, sdkPagesQuery, sdkQuery } from "../clients";
import { goalKeys } from "./keys";

export function goalQueryOptions(client: Client, number: number) {
	return sdkQuery({
		queryKey: goalKeys.detail(number),
		schema: zGetGoalResponse,
		send: (signal) => getGoal({ client, path: { number }, signal }),
		changesWith: [SAVED],
	});
}

/** Every goal, from new to old. */
export function goalListQueryOptions(client: Client) {
	return sdkPagesQuery({
		queryKey: goalKeys.list(),
		schema: zListGoalsResponse,
		send: (cursor, signal) => listGoals({ client, query: { cursor }, signal }),
		changesWith: [SAVED],
	});
}
