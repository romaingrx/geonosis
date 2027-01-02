import {
	type InfiniteData,
	infiniteQueryOptions,
	type QueryKey,
	queryOptions,
	type UseInfiniteQueryOptions,
	type UseQueryOptions,
} from "@tanstack/react-query";
import type { z } from "zod";
import { isNotFoundError, type RequestError } from "../errors";
import { type SdkResult, unwrapSdk } from "./unwrap";

interface Read<TData, TError, TKey extends QueryKey> extends Pick<
	UseQueryOptions<TData, RequestError, TData, TKey>,
	"gcTime" | "refetchInterval" | "staleTime"
> {
	queryKey: TKey;
	/** The generated schema of the operation. */
	schema: z.ZodType<NoInfer<TData>>;
	send: (signal: AbortSignal) => Promise<SdkResult<TData, TError>>;
}

/** The query of one SDK call. */
export function sdkQuery<TData, TError, TKey extends QueryKey>({
	schema,
	send,
	...options
}: Read<TData, TError, TKey>) {
	return queryOptions<TData, RequestError, TData, TKey>({
		...options,
		queryFn: ({ signal }) => unwrapSdk(send(signal), schema),
	});
}

/** The query of one SDK call, with null for what the server does not have. */
export function sdkQueryOrNull<TData, TError, TKey extends QueryKey>({
	queryKey,
	schema,
	send,
}: Pick<Read<TData, TError, TKey>, "queryKey" | "schema" | "send">) {
	return queryOptions<TData | null, RequestError, TData | null, TKey>({
		queryKey,
		queryFn: async ({ signal }) => {
			try {
				return await unwrapSdk(send(signal), schema);
			} catch (error) {
				if (isNotFoundError(error)) return null;
				throw error;
			}
		},
	});
}

type Cursor = string | undefined;

interface ReadPages<
	TPage extends { next: string | null },
	TError,
	TKey extends QueryKey,
> extends Pick<
	UseInfiniteQueryOptions<
		TPage,
		RequestError,
		InfiniteData<TPage, Cursor>,
		TKey,
		Cursor
	>,
	"refetchInterval"
> {
	queryKey: TKey;
	/** The generated schema of the operation. */
	schema: z.ZodType<NoInfer<TPage>>;
	/** The first page has no cursor. */
	send: (
		cursor: Cursor,
		signal: AbortSignal,
	) => Promise<SdkResult<TPage, TError>>;
}

/** The query of a list that the server sends in pages. */
export function sdkPagesQuery<
	TPage extends { next: string | null },
	TError,
	TKey extends QueryKey,
>({ schema, send, ...options }: ReadPages<TPage, TError, TKey>) {
	return infiniteQueryOptions<
		TPage,
		RequestError,
		InfiniteData<TPage, Cursor>,
		TKey,
		Cursor
	>({
		...options,
		queryFn: ({ pageParam, signal }) =>
			unwrapSdk(send(pageParam, signal), schema),
		initialPageParam: undefined,
		getNextPageParam: (page) => page.next,
	});
}
