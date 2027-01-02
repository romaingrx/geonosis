import type { Client } from "@geonosis/api/client";
import { followSignals } from "@geonosis/api/sdk";
import type { Signal } from "@geonosis/api/types";
import { zSignal } from "@geonosis/api/zod";
import {
	focusManager,
	hashKey,
	type Query,
	type QueryClient,
} from "@tanstack/react-query";
import { isNextPageFailed } from "../clients";
import { sleep } from "../lib/sleep";
import { refreshQueries } from "./query-refresh";

/** The server ends each stream after some minutes. */
const DELAY_AFTER_END_MS = 1000;
const DELAY_AFTER_FAILURE_MS = 5000;
/** The server gives a sign of life every 15 seconds. */
const LONGEST_SILENCE_MS = 40_000;

const ANYTHING: Signal = { kind: "anything" };

/** Which queries the signal makes old. */
function changedBy(signal: Signal) {
	const hash = hashKey([signal]);
	return ({ meta, state }: Query) =>
		// A refresh would clear the error before a person reads it.
		!isNextPageFailed(state) &&
		(meta?.changesWith?.some(
			(one) => signal.kind === "anything" || hashKey([one]) === hash,
		) ??
			false);
}

/** Follows one stream to its end. False when it failed. */
async function followOnce(
	client: Client,
	refresh: (signal: Signal) => void,
	stop: AbortSignal,
): Promise<boolean> {
	const silence = new AbortController();
	const giveUp = () => silence.abort();
	let timeout = setTimeout(giveUp, LONGEST_SILENCE_MS);
	const errors: unknown[] = [];
	const { stream } = await followSignals({
		client,
		signal: AbortSignal.any([stop, silence.signal]),
		// Its own delay would grow with each end, also days apart.
		sseMaxRetryAttempts: 1,
		onSseError: (error) => errors.push(error),
		onSseEvent: () => {
			clearTimeout(timeout);
			timeout = setTimeout(giveUp, LONGEST_SILENCE_MS);
		},
	});
	for await (const data of stream) {
		// A newer server can know more signals than this page.
		refresh(zSignal.safeParse(data).data ?? ANYTHING);
	}
	clearTimeout(timeout);
	return stop.aborted || (errors.length === 0 && !silence.signal.aborted);
}

async function follow(
	client: Client,
	refresh: (signal: Signal) => void,
	stop: AbortSignal,
): Promise<void> {
	/* oxlint-disable no-await-in-loop -- one stream after the other */
	while (!stop.aborted) {
		const isFine = await followOnce(client, refresh, stop);
		// Each stream starts with `anything`. Without one, the reads say why.
		if (!isFine) refresh(ANYTHING);
		await sleep(isFine ? DELAY_AFTER_END_MS : DELAY_AFTER_FAILURE_MS);
	}
	/* oxlint-enable no-await-in-loop */
}

/** Refreshes each query with `changesWith` when the server says so, as long as
 *  the tab is visible. Returns what stops it. */
export function refreshOnSignals(
	client: Client,
	queryClient: QueryClient,
): () => void {
	const refresh = (signal: Signal) =>
		refreshQueries(queryClient, changedBy(signal));
	let open: AbortController | null = null;
	const close = () => {
		open?.abort();
		open = null;
	};
	// A browser allows few connections to one server, so a hidden tab has none.
	const update = () => {
		if (!focusManager.isFocused()) {
			close();
			return;
		}
		if (open !== null) return;
		open = new AbortController();
		void follow(client, refresh, open.signal);
	};
	const unsubscribe = focusManager.subscribe(update);
	update();
	return () => {
		unsubscribe();
		close();
	};
}
