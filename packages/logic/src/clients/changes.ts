import type { Signal } from "@geonosis/api/types";
import type { QueryState } from "@tanstack/react-query";
import type { RequestError } from "../errors";

/** What the server says about one kind of data. */
export type ChangeSignal = Exclude<Signal, { kind: "anything" }>;

/** An issue, a run, a comment or a message. */
export const SAVED: ChangeSignal = { kind: "saved" };

declare module "@tanstack/react-query" {
	interface Register {
		queryMeta: { changesWith?: readonly ChangeSignal[] };
	}
}

const RETRY_INTERVAL_MS = 5000;
const SLOW_RETRY_INTERVAL_MS = 60_000;

export const isNextPageFailed = ({
	status,
	fetchMeta,
}: Pick<QueryState, "status" | "fetchMeta">) =>
	status === "error" && fetchMeta?.fetchMore !== undefined;

/** The options of a query that the server says when to read again. Without
 *  signals, it refreshes only when a person comes to its page. */
export function refreshedBy<TData>(
	changesWith: readonly ChangeSignal[] | undefined,
	/** Core could not read all that it has, and does not say when it can. */
	isBroken: (data: TData) => boolean = () => false,
) {
	if (changesWith === undefined) return {};
	return {
		meta: { changesWith },
		// The signals start again with the focus.
		refetchOnWindowFocus: false,
		// Nothing says when a failure is over. A failed next page stays longer,
		// so that a person can read it.
		refetchInterval: ({
			state,
		}: {
			state: QueryState<TData, RequestError>;
		}) => {
			if (isNextPageFailed(state)) return SLOW_RETRY_INTERVAL_MS;
			if (state.status === "error") return RETRY_INTERVAL_MS;
			return state.data !== undefined && isBroken(state.data)
				? SLOW_RETRY_INTERVAL_MS
				: false;
		},
	};
}
