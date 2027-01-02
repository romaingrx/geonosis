import { createClient } from "@geonosis/api/client";
import type { Signal } from "@geonosis/api/types";
import {
	QUERY_REFRESH_WINDOW_MS,
	refreshOnSignals,
} from "@geonosis/logic/events";
import {
	createTestQueryClient,
	errorResponse,
	openSignals,
} from "@geonosis/logic/testing";
import {
	focusManager,
	InfiniteQueryObserver,
	QueryObserver,
} from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";

const MINUTE_MS = 60_000;
const FIRST = "01a2c1ba-0000-7000-8000-000000000001";
const SECOND = "01a2c1ba-0000-7000-8000-000000000002";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
	focusManager.setFocused(undefined);
	vi.useRealTimers();
});

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** A page that follows the signals, as the signed-in app does. */
async function setup() {
	const signals = openSignals();
	const connect = vi.fn(() => Promise.resolve(signals.answer()));
	const queryClient = createTestQueryClient();
	const show = (
		key: string,
		changesWith?: Exclude<Signal, { kind: "anything" }>[],
	) => {
		const read = vi.fn(() => Promise.resolve(key));
		onTestFinished(
			new QueryObserver(queryClient, {
				queryKey: [key],
				queryFn: read,
				meta: changesWith ? { changesWith } : {},
			}).subscribe(() => {}),
		);
		return read;
	};
	const saved = show("saved", [{ kind: "saved" }]);
	const first = show("first", [{ kind: "conversation", run: FIRST }]);
	const second = show("second", [{ kind: "conversation", run: SECOND }]);
	const silent = show("silent");
	const stop = refreshOnSignals(
		createClient({ baseUrl: "http://geonosis.test", fetch: connect }),
		queryClient,
	);
	onTestFinished(stop);
	await wait(0);
	const reads = () =>
		[saved, first, second, silent].map((read) => read.mock.calls.length);
	return { signals, connect, queryClient, stop, reads };
}

it.each([
	["saved", { kind: "saved" }, [2, 1, 1, 1]],
	["a conversation", { kind: "conversation", run: SECOND }, [1, 1, 2, 1]],
	["the code of a run", { kind: "code", run: SECOND }, [1, 1, 1, 1]],
	["anything", { kind: "anything" }, [2, 2, 2, 1]],
	["something newer", { kind: "weather" }, [2, 2, 2, 1]],
])("reads again what changes with %s", async (_, signal, expected) => {
	const { signals, reads } = await setup();
	signals.send(signal);
	await wait(QUERY_REFRESH_WINDOW_MS);
	expect(reads()).toEqual(expected);
});

it("asks for nothing while nothing changes", async () => {
	const { signals, connect, reads } = await setup();
	const signsOfLife = setInterval(signals.sendSignOfLife, 15_000);
	await wait(MINUTE_MS);
	clearInterval(signsOfLife);
	expect(reads()).toEqual([1, 1, 1, 1]);
	expect(connect).toHaveBeenCalledOnce();
});

it("follows again after the server ended the stream", async () => {
	const { signals, connect, reads } = await setup();
	signals.end();
	await wait(1000);
	expect(connect).toHaveBeenCalledTimes(2);
	expect(reads()).toEqual([1, 1, 1, 1]);
	signals.send({ kind: "saved" });
	await wait(QUERY_REFRESH_WINDOW_MS);
	expect(reads()).toEqual([2, 1, 1, 1]);
});

it.each([
	["does not answer", () => Promise.reject(new TypeError("offline"))],
	["refuses", () => Promise.resolve(errorResponse("not_signed_in"))],
])("reads by itself while the server %s", async (_, fail) => {
	const { signals, connect, reads } = await setup();
	connect.mockImplementation(fail);
	signals.end();
	await wait(1000 + QUERY_REFRESH_WINDOW_MS);
	expect(reads()).toEqual([2, 2, 2, 1]);
	await wait(5000);
	expect(reads()).toEqual([3, 3, 3, 1]);

	connect.mockImplementation(() => Promise.resolve(signals.answer()));
	await wait(5000);
	const before = reads();
	await wait(30_000);
	expect(reads()).toEqual(before);
});

it("does not trust a stream without a sign of life", async () => {
	const { connect, reads } = await setup();
	await wait(MINUTE_MS);
	expect(connect).toHaveBeenCalledTimes(2);
	expect(reads()).toEqual([2, 2, 2, 1]);
});

it("has no stream while the tab is hidden", async () => {
	const { signals, connect } = await setup();
	expect(signals.count).toBe(1);
	focusManager.setFocused(false);
	await wait(MINUTE_MS);
	expect(signals.count).toBe(0);
	expect(connect).toHaveBeenCalledOnce();
	focusManager.setFocused(true);
	await wait(0);
	expect(signals.count).toBe(1);
});

it("has no stream after it stops", async () => {
	const { signals, connect, stop } = await setup();
	stop();
	await wait(MINUTE_MS);
	expect(signals.count).toBe(0);
	expect(connect).toHaveBeenCalledOnce();
});

it.each([
	["fails before", false],
	["fails after", true],
])(
	"reads again only when a person retried a next page that %s the signal",
	async (_, isFirst) => {
		const { signals, queryClient } = await setup();
		const read = vi.fn(({ pageParam }: { pageParam: number }) =>
			pageParam === 0
				? Promise.resolve("page")
				: new Promise<string>((_resolve, reject) => {
						setTimeout(
							reject,
							1.5 * QUERY_REFRESH_WINDOW_MS,
							new Error("no answer"),
						);
					}),
		);
		const pages = new InfiniteQueryObserver(queryClient, {
			queryKey: ["pages"],
			queryFn: read,
			initialPageParam: 0,
			getNextPageParam: () => 1,
			meta: { changesWith: [{ kind: "saved" }] },
		});
		onTestFinished(pages.subscribe(() => {}));
		await wait(0);
		if (isFirst) signals.send({ kind: "saved" });
		void pages.fetchNextPage();
		await wait(2 * QUERY_REFRESH_WINDOW_MS);
		if (!isFirst) signals.send({ kind: "saved" });
		await wait(3 * QUERY_REFRESH_WINDOW_MS);
		expect(read).toHaveBeenCalledTimes(2);
		expect(pages.getCurrentResult().isFetchNextPageError).toBe(true);

		read.mockImplementation(() => Promise.resolve("new"));
		void pages.fetchNextPage();
		await wait(QUERY_REFRESH_WINDOW_MS);
		expect(pages.getCurrentResult().data?.pages).toEqual(["new", "new"]);
	},
);
