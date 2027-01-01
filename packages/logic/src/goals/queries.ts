import type { Client } from "@geonosis/api/client";
import { getGoal } from "@geonosis/api/sdk";
import type { Goal } from "@geonosis/api/types";
import { zGetGoalResponse } from "@geonosis/api/zod";
import { queryOptions } from "@tanstack/react-query";
import { unwrapSdk } from "../clients";
import type { RequestError } from "../errors";
import { goalKeys } from "./keys";

export function goalQueryOptions(client: Client, number: number) {
	return queryOptions<
		Goal,
		RequestError,
		Goal,
		ReturnType<typeof goalKeys.detail>
	>({
		queryKey: goalKeys.detail(number),
		queryFn: ({ signal }) =>
			unwrapSdk(
				getGoal({ client, path: { number }, signal }),
				zGetGoalResponse,
			),
	});
}
