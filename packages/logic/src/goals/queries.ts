import type { Client } from "@geonosis/api/client";
import { getGoal } from "@geonosis/api/sdk";
import { zGetGoalResponse } from "@geonosis/api/zod";
import { SAVED, sdkQuery } from "../clients";
import { goalKeys } from "./keys";

export function goalQueryOptions(client: Client, number: number) {
	return sdkQuery({
		queryKey: goalKeys.detail(number),
		schema: zGetGoalResponse,
		send: (signal) => getGoal({ client, path: { number }, signal }),
		changesWith: [SAVED],
	});
}
