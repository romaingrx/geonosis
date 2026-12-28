import type {
	MutationFunction,
	MutationScope,
	QueryClient,
} from "@tanstack/react-query";

/**
 * Cache update applied on mutation success — runs *before* the
 * invalidations declared in `invalidateKeys`. Use this slot to seed
 * the response payload into a detail / row cache so the UI updates
 * instantly without waiting for a refetch.
 *
 * The `invalidateKeys` step runs afterwards, so the list refetches
 * counts and order in the background.
 */
export type EntityMutationCacheUpdate<TData, TVariables> = (
	data: TData,
	variables: TVariables,
	queryClient: QueryClient,
) => void;

export interface EntityMutationConfig<TData, TVariables> {
	/**
	 * Throws a `RequestError`. Narrow it in `onError` with the guards of
	 * `@geonosis/logic/errors`.
	 */
	mutationFn: MutationFunction<TData, TVariables>;
	/** Mutations with the same scope run one after another. */
	scope?: MutationScope;
	/**
	 * Query keys to invalidate on success. Each key is invalidated
	 * with prefix-match semantics (TanStack default), so the root key of a
	 * list invalidates each of its pages and filters.
	 */
	invalidateKeys?: readonly (readonly unknown[])[];
	/**
	 * Optional cache update applied to the response *before* the
	 * `invalidateKeys` step fires.
	 */
	cacheUpdate?: EntityMutationCacheUpdate<TData, TVariables>;
}

/** The complete options of a write, so an undo can send its inverse
 *  request with the same scope and cache updates. */
export interface EntityMutationOptions<TData, TVariables> {
	mutationFn: MutationFunction<TData, TVariables>;
	scope?: MutationScope;
	/** Runs `cacheUpdate` (if any), then invalidates every key in
	 *  `invalidateKeys`. */
	onSuccess: (data: TData, variables: TVariables) => void;
}

/** The options of a write for `useMutation`. The caller shows the toasts and
 *  the form errors. */
export function buildEntityMutation<TData, TVariables>(
	queryClient: QueryClient,
	config: EntityMutationConfig<TData, TVariables>,
): EntityMutationOptions<TData, TVariables> {
	const { mutationFn, scope, invalidateKeys, cacheUpdate } = config;
	return {
		mutationFn,
		scope,
		onSuccess: (data, variables) => {
			cacheUpdate?.(data, variables, queryClient);
			if (!invalidateKeys) return;
			for (const key of invalidateKeys) {
				void queryClient.invalidateQueries({ queryKey: key });
			}
		},
	};
}
