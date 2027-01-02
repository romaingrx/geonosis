import { type Client, createClient } from "@geonosis/api/client";
import { goalQueryOptions } from "@geonosis/logic/goals";
import {
	issueChangeQueryOptions,
	issueCodeQueryOptions,
	issueHistoryQueryOptions,
	issueListQueryOptions,
	issueQueryOptions,
	openDecisionsQueryOptions,
} from "@geonosis/logic/issues";
import { mapListQueryOptions, mapQueryOptions } from "@geonosis/logic/maps";
import { runCodeQueryOptions } from "@geonosis/logic/runs";
import { createTestQueryClient } from "@geonosis/logic/testing";
import type { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";

const QUERIES: Record<
	string,
	(queries: QueryClient, client: Client) => Promise<unknown>
> = {
	goal: (queries, client) => queries.query(goalQueryOptions(client, 7)),
	issue: (queries, client) => queries.query(issueQueryOptions(client, 7)),
	"change of an issue": (queries, client) =>
		queries.query(issueChangeQueryOptions(client, 7)),
	"code of a question": (queries, client) =>
		queries.query(issueCodeQueryOptions(client, 7, "decision")),
	"code of a run": (queries, client) =>
		queries.query(runCodeQueryOptions(client, "run")),
	"history of an issue": (queries, client) =>
		queries.infiniteQuery(issueHistoryQueryOptions(client, 7)),
	issues: (queries, client) =>
		queries.infiniteQuery(issueListQueryOptions(client)),
	"open questions": (queries, client) =>
		queries.query(openDecisionsQueryOptions(client)),
	map: (queries, client) => queries.query(mapQueryOptions(client, "poggle")),
	maps: (queries, client) => queries.infiniteQuery(mapListQueryOptions(client)),
};

it.each(Object.entries(QUERIES))(
	"stops the request of the %s when its query is cancelled",
	async (_, run) => {
		const fetch = vi.fn<typeof globalThis.fetch>(
			() => new Promise<Response>(() => {}),
		);
		const client = createClient({ baseUrl: "http://geonosis.test", fetch });
		const queryClient = createTestQueryClient();

		const result = run(queryClient, client).catch(() => "cancelled");
		await vi.waitFor(() => {
			expect(fetch).toHaveBeenCalledOnce();
		});
		await queryClient.cancelQueries();

		expect(fetch.mock.calls[0]?.[0]).toHaveProperty("signal.aborted", true);
		expect(await result).toBe("cancelled");
	},
);
