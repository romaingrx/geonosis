import { type Client, createClient } from "@geonosis/api/client";
import { getGoal, getMap, listMaps } from "@geonosis/api/sdk";
import type { Goal } from "@geonosis/api/types";
import {
	zGetGoalResponse,
	zGetMapResponse,
	zListMapsResponse,
} from "@geonosis/api/zod";
import {
	sdkPagesQuery,
	sdkQuery,
	sdkQueryOrNull,
} from "@geonosis/logic/clients";
import { conversationQueryOptions } from "@geonosis/logic/conversations";
import { HttpError } from "@geonosis/logic/errors";
import { createTestQueryClient, errorResponse } from "@geonosis/logic/testing";
import { environmentManager, QueryObserver } from "@tanstack/react-query";
import {
	afterAll,
	beforeAll,
	describe,
	expect,
	expectTypeOf,
	it,
	onTestFinished,
	vi,
} from "vitest";
import { z } from "zod";

const queryKey = ["test"] as const;

const goalQuery = (client: Client) =>
	sdkQuery({
		queryKey,
		schema: zGetGoalResponse,
		send: (signal) => getGoal({ client, path: { number: 7 }, signal }),
	});

const mapQuery = (client: Client) =>
	sdkQueryOrNull({
		queryKey,
		schema: zGetMapResponse,
		send: (signal) => getMap({ client, path: { product: "poggle" }, signal }),
	});

const mapPagesQuery = (client: Client) =>
	sdkPagesQuery({
		queryKey,
		schema: zListMapsResponse,
		send: (cursor, signal) => listMaps({ client, query: { cursor }, signal }),
	});

/** Runs each helper, with `fetch` as the server. */
function setup(fetch: typeof globalThis.fetch) {
	const client = createClient({ baseUrl: "http://geonosis.test", fetch });
	const queryClient = createTestQueryClient();
	return {
		run: {
			sdkQuery: () => queryClient.query(goalQuery(client)),
			sdkQueryOrNull: () => queryClient.query(mapQuery(client)),
			sdkPagesQuery: () => queryClient.infiniteQuery(mapPagesQuery(client)),
		},
	};
}

describe.each(["sdkQuery", "sdkQueryOrNull", "sdkPagesQuery"] as const)(
	"%s",
	(helper) => {
		it("refuses an answer that does not fit its schema", async () => {
			const { run } = setup(() =>
				Promise.resolve(Response.json({ colour: "red" })),
			);

			await expect(run[helper]()).rejects.toBeInstanceOf(HttpError);
		});
	},
);

describe("what the server does not have", () => {
	const { run } = setup(() => Promise.resolve(errorResponse("map_not_found")));

	it("is an error of sdkQuery", async () => {
		await expect(run.sdkQuery()).rejects.toMatchObject({ status: 404 });
	});

	it("is null for sdkQueryOrNull", async () => {
		await expect(run.sdkQueryOrNull()).resolves.toBeNull();
	});
});

it("keeps the other errors of sdkQueryOrNull", async () => {
	const { run } = setup(() => Promise.resolve(errorResponse("internal")));

	await expect(run.sdkQueryOrNull()).rejects.toMatchObject({ status: 500 });
});

it("asks for the next page with the cursor of the last one", async () => {
	const fetch = vi.fn<typeof globalThis.fetch>();
	fetch
		.mockResolvedValueOnce(Response.json({ items: [], next: "two" }))
		.mockResolvedValueOnce(Response.json({ items: [], next: null }));
	const client = createClient({ baseUrl: "http://geonosis.test", fetch });

	const { pages } = await createTestQueryClient().infiniteQuery({
		...mapPagesQuery(client),
		// More than there are.
		pages: 3,
	});

	expect(pages).toHaveLength(2);
	expect(fetch.mock.calls.map(([request]) => new Request(request).url)).toEqual(
		[
			"http://geonosis.test/api/maps",
			"http://geonosis.test/api/maps?cursor=two",
		],
	);
});

it("takes its types from the request", () => {
	const client = createClient({ baseUrl: "http://geonosis.test" });
	const { queryKey: goalKey } = goalQuery(client);

	expectTypeOf(createTestQueryClient().getQueryData(goalKey)).toEqualTypeOf<
		Goal | undefined
	>();
	sdkQuery({
		queryKey,
		// @ts-expect-error -- the schema has only a part of the answer.
		schema: z.object({ number: z.number() }),
		send: (signal) => getGoal({ client, path: { number: 7 }, signal }),
	});
});

/** Shows a conversation, and stops with the test. */
function follow(client: Client) {
	vi.useFakeTimers();
	onTestFinished(() => void vi.useRealTimers());
	onTestFinished(
		new QueryObserver(
			createTestQueryClient(),
			conversationQueryOptions(client, "run"),
		).subscribe(() => {}),
	);
}

describe("a query that the server says when to read again", () => {
	const SECOND_MS = 1000;
	const page = { items: [], next: "1", is_current: true };

	// Without a browser, TanStack Query has no timers.
	beforeAll(() => environmentManager.setIsServer(() => false));
	afterAll(() => environmentManager.setIsServer(() => true));

	it.each([
		["nothing", () => Response.json(page), 0],
		["a failure every 5 seconds", () => errorResponse("internal"), 12],
		[
			"what core could not translate every minute",
			() => Response.json({ ...page, is_current: false }),
			1,
		],
	])("asks again by itself after %s", async (_, answer, times) => {
		const fetch = vi.fn(() => Promise.resolve(answer()));
		follow(createClient({ baseUrl: "http://geonosis.test", fetch }));
		await vi.advanceTimersByTimeAsync(0);
		const before = fetch.mock.calls.length;
		await vi.advanceTimersByTimeAsync(61 * SECOND_MS);
		expect(fetch.mock.calls.length - before).toBe(times);
	});
});
