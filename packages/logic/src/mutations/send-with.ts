import {
	MutationObserver,
	type MutationObserverOptions,
	type QueryClient,
} from "@tanstack/react-query";
import type { RequestError } from "../errors";

/** Sends one request with `options` through the mutation cache, so the
 *  handlers of the cache run. The request needs no component. */
export function sendWith<TData, TVariables, TContext>(
	queryClient: QueryClient,
	options: MutationObserverOptions<TData, RequestError, TVariables, TContext>,
	variables: TVariables,
): Promise<TData> {
	const observer = new MutationObserver(queryClient, options);
	// An observer keeps its mutation in the cache until a reset.
	return observer.mutate(variables).finally(() => observer.reset());
}
