import { apiError } from "@geonosis/logic/testing";
import { describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../src/query-client";

describe("createQueryClient", () => {
	it.each([
		["internal", 2],
		["issue_not_found", 1],
	] as const)(
		"sends a request that fails with %s %i time(s)",
		async (code, times) => {
			const queryFn = vi.fn().mockRejectedValue(apiError(code));
			await expect(
				createQueryClient().query({ queryKey: [code], queryFn, retryDelay: 0 }),
			).rejects.toMatchObject({ body: { code } });
			expect(queryFn).toHaveBeenCalledTimes(times);
		},
	);

	it("refreshes the data on screen when the connection comes back", () => {
		expect(
			createQueryClient().defaultQueryOptions({ queryKey: ["issue"] }),
		).toMatchObject({ refetchOnReconnect: true });
	});
});
