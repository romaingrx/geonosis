import {
	focusManager,
	type Query,
	type QueryClient,
} from "@tanstack/react-query";
import { isNextPageFailed } from "../clients";
import { sleep } from "../lib/sleep";

/** The requests inside this window refetch each query once. */
export const QUERY_REFRESH_WINDOW_MS = 200;

/** No wait of a refresh is longer than this. */
export const QUERY_REFRESH_MAX_WAIT_MS = 10_000;

type QueryPredicate = (query: Query) => boolean;

/**
 * Resolves when *done* is true, or after *longest*. It checks *done* again at
 * each change that *subscribe* reports.
 */
function until(
	subscribe: (listener: () => void) => () => void,
	done: () => boolean,
	longest?: number,
): Promise<void> {
	if (done()) return Promise.resolve();
	return new Promise((resolve) => {
		const settle = () => {
			unsubscribe();
			clearTimeout(timeout);
			resolve();
		};
		const unsubscribe = subscribe(() => {
			if (done()) settle();
		});
		const timeout =
			longest === undefined ? undefined : setTimeout(settle, longest);
	});
}

/**
 * Refetches the queries that a change on the server can make old:
 *
 * 1. It waits for the window, so a burst of requests refetches each query
 *    once.
 * 2. Each matched query waits until no mutation is pending and no fetch of its
 *    own is in flight. A refetch during a save can overwrite its optimistic
 *    value, and the save refetches when it settles. A fetch in flight can
 *    read the rows before the change, and its result clears an
 *    invalidation. An invalidation also cancels a refetch in flight, so a
 *    steady stream of requests would restart a slow query.
 * 3. A refetch would clear the error of a failed next page before a person
 *    reads it, so the query waits until that error is over.
 * 4. It invalidates the query. A visible tab refetches an active one. A
 *    hidden tab only marks it stale, so it sends no request.
 *
 * The wait of step 2 stops after {@link QUERY_REFRESH_MAX_WAIT_MS}, so a
 * long upload or a fetch that never settles does not stop the refreshes. A
 * refetch that takes longer can thus restart.
 */
class QueryRefresh {
	readonly #queryClient: QueryClient;
	#requests: QueryPredicate[] = [];
	readonly #waiting = new Set<Query>();

	constructor(queryClient: QueryClient) {
		this.#queryClient = queryClient;
	}

	request(matches: QueryPredicate): void {
		this.#requests.push(matches);
		if (this.#requests.length === 1) void this.#endOfWindow();
	}

	async #endOfWindow(): Promise<void> {
		await sleep(QUERY_REFRESH_WINDOW_MS);
		const requests = this.#requests;
		this.#requests = [];
		for (const query of this.#queryClient.getQueryCache().findAll({
			predicate: (one) => requests.some((matches) => matches(one)),
		})) {
			void this.#refresh(query);
		}
	}

	async #refresh(query: Query): Promise<void> {
		// A refresh that still waits covers this change too.
		if (this.#waiting.has(query)) return;
		this.#waiting.add(query);
		const queryClient = this.#queryClient;
		const cache = queryClient.getQueryCache();
		await until(
			(listener) => {
				const mutations = queryClient.getMutationCache().subscribe(listener);
				const queries = cache.subscribe(listener);
				return () => {
					mutations();
					queries();
				};
			},
			() =>
				queryClient.isMutating() === 0 &&
				query.state.fetchStatus !== "fetching",
			QUERY_REFRESH_MAX_WAIT_MS,
		);
		await until(
			(listener) => cache.subscribe(listener),
			() =>
				!isNextPageFailed(query.state) || cache.get(query.queryHash) !== query,
		);
		this.#waiting.delete(query);
		void queryClient.invalidateQueries({
			predicate: (one) => one === query,
			refetchType: focusManager.isFocused() ? "active" : "none",
		});
	}
}

const refreshes = new WeakMap<QueryClient, QueryRefresh>();

/**
 * Invalidate, in the next round, each query that *matches* accepts, after a
 * change on the server that the cache did not see.
 */
export function refreshQueries(
	queryClient: QueryClient,
	matches: QueryPredicate,
): void {
	let refresh = refreshes.get(queryClient);
	if (refresh === undefined) {
		refresh = new QueryRefresh(queryClient);
		refreshes.set(queryClient, refresh);
	}
	refresh.request(matches);
}
