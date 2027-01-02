import {
	type InfiniteData,
	infiniteQueryOptions,
	type QueryKey,
	queryOptions,
	type UseQueryOptions,
} from "@tanstack/react-query";
import type { z } from "zod";
import { isInvalidError, isNotFoundError, type RequestError } from "../errors";
import { type ChangeSignal, refreshedBy } from "./changes";
import { type SdkResult, unwrapSdk } from "./unwrap";

interface Refreshed {
	/** What the server says when this is old. */
	changesWith?: readonly ChangeSignal[];
}

interface Read<TData, TError, TKey extends QueryKey>
	extends
		Refreshed,
		Pick<
			UseQueryOptions<TData, RequestError, TData, TKey>,
			"gcTime" | "staleTime"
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
	changesWith,
	...options
}: Read<TData, TError, TKey>) {
	return queryOptions<TData, RequestError, TData, TKey>({
		...options,
		...refreshedBy(changesWith),
		queryFn: ({ signal }) => unwrapSdk(send(signal), schema),
	});
}

/** The query of one SDK call, with null for what the server does not have. */
export function sdkQueryOrNull<TData, TError, TKey extends QueryKey>({
	queryKey,
	schema,
	send,
	changesWith,
}: Omit<Read<TData, TError, TKey>, "gcTime" | "staleTime">) {
	return queryOptions<TData | null, RequestError, TData | null, TKey>({
		...refreshedBy(changesWith),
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
> extends Refreshed {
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
>({ queryKey, schema, send, changesWith }: ReadPages<TPage, TError, TKey>) {
	return infiniteQueryOptions<
		TPage,
		RequestError,
		InfiniteData<TPage, Cursor>,
		TKey,
		Cursor
	>({
		...refreshedBy(changesWith),
		queryKey,
		queryFn: ({ pageParam, signal }) =>
			unwrapSdk(send(pageParam, signal), schema),
		initialPageParam: undefined,
		getNextPageParam: (page) => page.next,
	});
}

interface ReadGrowing<
	TData extends { next: string | undefined },
	TPage extends { items: ReadonlyArray<unknown> },
	TError,
	TKey extends QueryKey,
>
	extends
		Refreshed,
		Pick<
			UseQueryOptions<TData, RequestError, TData, TKey>,
			"structuralSharing"
		> {
	queryKey: TKey;
	/** The generated schema of the operation. */
	schema: z.ZodType<NoInfer<TPage>>;
	send: (
		cursor: Cursor,
		signal: AbortSignal,
	) => Promise<SdkResult<TPage, TError>>;
	/** Before the first page. */
	start: TData;
	add: (data: TData, page: TPage) => TData;
	isBroken?: (data: TData) => boolean;
}

/** The query of a list that only grows at its end. A refresh asks only for what
 *  is new, and each page shows before the next one comes. */
export function sdkGrowingQuery<
	TData extends { next: string | undefined },
	TPage extends { items: ReadonlyArray<unknown> },
	TError,
	TKey extends QueryKey,
>({
	queryKey,
	schema,
	send,
	start,
	add,
	changesWith,
	isBroken,
	...options
}: ReadGrowing<TData, TPage, TError, TKey>) {
	return queryOptions<TData, RequestError, TData, TKey>({
		...options,
		...refreshedBy(changesWith, isBroken),
		queryKey,
		queryFn: async ({ client, signal }) => {
			const read = async (data: TData): Promise<TData> => {
				const page = await unwrapSdk(send(data.next, signal), schema);
				const more = add(data, page);
				if (page.items.length === 0) return more;
				client.setQueryData<TData>(queryKey, more);
				return read(more);
			};
			const known = () => client.getQueryData<TData>(queryKey) ?? start;
			try {
				return await read(known());
			} catch (error) {
				// The server wrote the list again, so its places are others.
				if (known().next === undefined || !isInvalidError(error)) throw error;
				return read(start);
			}
		},
	});
}
