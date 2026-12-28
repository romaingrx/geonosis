import { createClient } from "@geonosis/api/client";
import { issueQueryOptions } from "@geonosis/logic/issues";
import { createTestQueryClient } from "@geonosis/logic/testing";
import { expect, it, vi } from "vitest";

it("stops the request when its query is cancelled", async () => {
	const fetch = vi.fn<typeof globalThis.fetch>(
		() => new Promise<Response>(() => {}),
	);
	const client = createClient({ baseUrl: "http://geonosis.test", fetch });
	const queryClient = createTestQueryClient();
	const options = issueQueryOptions(client, 7);

	const result = queryClient.query(options).catch(() => "cancelled");
	await vi.waitFor(() => {
		expect(fetch).toHaveBeenCalledOnce();
	});
	await queryClient.cancelQueries({ queryKey: options.queryKey });

	expect(fetch.mock.calls[0]?.[0]).toHaveProperty("signal.aborted", true);
	expect(await result).toBe("cancelled");
});
