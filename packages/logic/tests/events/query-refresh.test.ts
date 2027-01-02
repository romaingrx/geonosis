import {
	QUERY_REFRESH_MAX_WAIT_MS,
	QUERY_REFRESH_WINDOW_MS,
	refreshQueries,
} from "@geonosis/logic/events";
import { createTestQueryClient } from "@geonosis/logic/testing";
import {
	focusManager,
	MutationObserver,
	type Query,
	type QueryClient,
	QueryObserver,
} from "@tanstack/react-query";
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	type MockInstance,
	vi,
} from "vitest";

type Invalidate = MockInstance<QueryClient["invalidateQueries"]>;

/** A query function whose response comes at `respond()`. */
function slowFetch() {
	let respond!: () => void;
	const queryFn = () =>
		new Promise<string>((resolve) => {
			respond = () => resolve("data");
		});
	return { queryFn, respond: () => respond() };
}

function isKey(key: string) {
	return (query: Query) => query.queryKey[0] === key;
}

describe("refreshQueries", () => {
	let queryClient: QueryClient;
	let invalidate: Invalidate;
	let unsubscribes: (() => void)[];

	beforeEach(() => {
		vi.useFakeTimers();
		queryClient = createTestQueryClient();
		queryClient.mount();
		invalidate = vi.spyOn(queryClient, "invalidateQueries");
		unsubscribes = [];
	});

	afterEach(() => {
		for (const unsubscribe of unsubscribes) unsubscribe();
		queryClient.unmount();
		focusManager.setFocused(undefined);
		vi.useRealTimers();
	});

	function observe(key: string, queryFn: () => Promise<string>) {
		const observer = new QueryObserver(queryClient, {
			queryKey: [key],
			queryFn,
			staleTime: Number.POSITIVE_INFINITY,
		});
		unsubscribes.push(observer.subscribe(() => undefined));
		return observer;
	}

	function pendingSave() {
		let settle!: () => void;
		const mutation = new MutationObserver(queryClient, {
			mutationFn: () =>
				new Promise<void>((resolve) => {
					settle = resolve;
				}),
		});
		const saved = mutation.mutate();
		return {
			settle: async () => {
				settle();
				await saved;
			},
		};
	}

	it("refetches each matched query once after the window, for a burst of requests", async () => {
		const fetchRuns = vi.fn(() => Promise.resolve("runs"));
		const fetchTasks = vi.fn(() => Promise.resolve("tasks"));
		observe("runs", fetchRuns);
		observe("tasks", fetchTasks);
		await vi.advanceTimersByTimeAsync(0);

		refreshQueries(queryClient, isKey("runs"));
		refreshQueries(queryClient, isKey("runs"));
		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS - 1);
		expect(fetchRuns).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS + 1);
		expect(invalidate).toHaveBeenCalledTimes(1);
		expect(fetchRuns).toHaveBeenCalledTimes(2);
		expect(fetchTasks).toHaveBeenCalledTimes(1);
	});

	it("refetches in a next round for a request that comes while a round waits", async () => {
		const read = slowFetch();
		const fetchTasks = vi.fn(read.queryFn);
		const fetchRuns = vi.fn(() => Promise.resolve("runs"));
		observe("tasks", fetchTasks);
		observe("runs", fetchRuns);
		refreshQueries(queryClient, isKey("tasks"));
		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS);

		refreshQueries(queryClient, isKey("runs"));
		read.respond();
		await vi.advanceTimersByTimeAsync(0);
		expect(fetchTasks).toHaveBeenCalledTimes(2);
		expect(fetchRuns).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS);
		expect(fetchRuns).toHaveBeenCalledTimes(2);
	});

	it("waits until no mutation is pending", async () => {
		observe("tasks", () => Promise.resolve("tasks"));
		await vi.advanceTimersByTimeAsync(0);
		const save = pendingSave();

		refreshQueries(queryClient, isKey("tasks"));
		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS * 4);
		expect(invalidate).not.toHaveBeenCalled();

		await save.settle();
		await vi.advanceTimersByTimeAsync(0);
		expect(invalidate).toHaveBeenCalledTimes(1);
	});

	it("refetches a first read in flight after it settles, because it can read the old row", async () => {
		const read = slowFetch();
		const fetchTasks = vi.fn(read.queryFn);
		observe("tasks", fetchTasks);

		refreshQueries(queryClient, isKey("tasks"));
		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS);
		expect(invalidate).not.toHaveBeenCalled();

		read.respond();
		await vi.advanceTimersByTimeAsync(0);
		expect(fetchTasks).toHaveBeenCalledTimes(2);
	});

	it("does not hold up a query while another one still reads", async () => {
		const fetchTasks = vi.fn(() => Promise.resolve("tasks"));
		observe("tasks", fetchTasks);
		observe("runs", slowFetch().queryFn);
		await vi.advanceTimersByTimeAsync(0);

		refreshQueries(queryClient, () => true);
		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS);

		expect(fetchTasks).toHaveBeenCalledTimes(2);
	});

	it("waits for a save that starts while it waits for a read in flight", async () => {
		const read = slowFetch();
		observe("tasks", read.queryFn);
		refreshQueries(queryClient, isKey("tasks"));
		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS);

		const save = pendingSave();
		read.respond();
		await vi.advanceTimersByTimeAsync(0);
		expect(invalidate).not.toHaveBeenCalled();

		await save.settle();
		await vi.advanceTimersByTimeAsync(0);
		expect(invalidate).toHaveBeenCalledTimes(1);
	});

	it("does not restart a slow refetch for the next request", async () => {
		const fetchTasks = vi.fn(() => Promise.resolve("tasks"));
		observe("tasks", fetchTasks);
		await vi.advanceTimersByTimeAsync(0);
		const refetch = slowFetch();
		fetchTasks.mockImplementationOnce(refetch.queryFn);

		refreshQueries(queryClient, isKey("tasks"));
		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS);
		refreshQueries(queryClient, isKey("tasks"));
		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS * 4);
		expect(fetchTasks).toHaveBeenCalledTimes(2);

		refetch.respond();
		await vi.advanceTimersByTimeAsync(0);
		expect(fetchTasks).toHaveBeenCalledTimes(3);
	});

	it("refetches after the maximum wait while a mutation stays pending", async () => {
		observe("tasks", () => Promise.resolve("tasks"));
		await vi.advanceTimersByTimeAsync(0);
		pendingSave();

		refreshQueries(queryClient, isKey("tasks"));
		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS);
		expect(invalidate).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_MAX_WAIT_MS);
		expect(invalidate).toHaveBeenCalledTimes(1);
	});

	it("refetches after the maximum wait while a read stays in flight", async () => {
		observe("tasks", slowFetch().queryFn);

		refreshQueries(queryClient, isKey("tasks"));
		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS);
		expect(invalidate).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_MAX_WAIT_MS);
		expect(invalidate).toHaveBeenCalledTimes(1);
	});

	it("sends no request from a hidden tab, and refetches when the tab gets focus", async () => {
		const fetchRuns = vi.fn(() => Promise.resolve("runs"));
		observe("runs", fetchRuns);
		await vi.advanceTimersByTimeAsync(0);
		focusManager.setFocused(false);

		refreshQueries(queryClient, isKey("runs"));
		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS);
		expect(fetchRuns).toHaveBeenCalledTimes(1);

		focusManager.setFocused(true);
		await vi.advanceTimersByTimeAsync(0);
		expect(fetchRuns).toHaveBeenCalledTimes(2);
	});

	it("keeps a read in flight in a hidden tab stale until the tab gets focus", async () => {
		const fetchRuns = vi.fn(() => Promise.resolve("runs"));
		const runs = observe("runs", fetchRuns);
		await vi.advanceTimersByTimeAsync(0);
		const read = slowFetch();
		fetchRuns.mockImplementationOnce(read.queryFn);
		void runs.refetch();
		focusManager.setFocused(false);

		refreshQueries(queryClient, isKey("runs"));
		await vi.advanceTimersByTimeAsync(QUERY_REFRESH_WINDOW_MS);
		read.respond();
		await vi.advanceTimersByTimeAsync(0);
		expect(fetchRuns).toHaveBeenCalledTimes(2);

		focusManager.setFocused(true);
		await vi.advanceTimersByTimeAsync(0);
		expect(fetchRuns).toHaveBeenCalledTimes(3);
	});
});
