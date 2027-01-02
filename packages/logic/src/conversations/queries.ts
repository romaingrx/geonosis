import type { Client } from "@geonosis/api/client";
import { getRunAtif } from "@geonosis/api/sdk";
import type { AtifPage, AtifRecord } from "@geonosis/api/types";
import { zGetRunAtifResponse } from "@geonosis/api/zod";
import {
	queryOptions,
	experimental_streamedQuery as streamedQuery,
} from "@tanstack/react-query";
import { unwrapSdk } from "../clients";
import { isInvalidError, type RequestError } from "../errors";
import { conversationKeys } from "./keys";

const REFRESH_INTERVAL_MS = 5000;

/** What the page has of a conversation by now. */
export interface Conversation {
	records: ReadonlyArray<AtifRecord>;
	/** Where the next record starts. Undefined before the first page. */
	next: string | undefined;
	/** The page has all that core has now. */
	isLoaded: boolean;
	/** Nothing is missing before its end, and nothing comes after it. */
	isComplete: boolean;
	/** False when core could not translate all that it has. */
	isCurrent: boolean;
}

interface Part {
	/** Undefined for the first page, which starts the conversation again. */
	cursor: string | undefined;
	page: AtifPage;
}

const NOTHING: Conversation = {
	records: [],
	next: undefined,
	isLoaded: false,
	isComplete: false,
	isCurrent: true,
};

const isEnd = (record: AtifRecord | undefined) =>
	record?.type === "extension" && record.extension.data["kind"] === "end";

function append(before: Conversation, { cursor, page }: Part): Conversation {
	const records = cursor === undefined ? [] : before.records;
	return {
		records: page.items.length === 0 ? records : [...records, ...page.items],
		next: page.next,
		isLoaded: page.items.length === 0,
		isComplete: isEnd(page.items.at(-1) ?? records.at(-1)),
		isCurrent: page.is_current,
	};
}

/** Everything after `start`, one page after the other. */
async function* partsAfter(
	start: string | undefined,
	read: (cursor: string | undefined) => Promise<AtifPage>,
): AsyncGenerator<Part> {
	let cursor = start;
	for (;;) {
		let page: AtifPage;
		try {
			// oxlint-disable-next-line no-await-in-loop -- each page names the next one.
			page = await read(cursor);
		} catch (error) {
			if (cursor === undefined || !isInvalidError(error)) throw error;
			// Core translated the conversation again, so its places are others.
			cursor = undefined;
			continue;
		}
		yield { cursor, page };
		if (page.items.length === 0) return;
		cursor = page.next;
	}
}

/** The conversation of a run. It asks only for what is new, until its end. */
export function conversationQueryOptions(client: Client, run: string) {
	const queryKey = conversationKeys.run(run);
	return queryOptions<
		Conversation,
		RequestError,
		Conversation,
		typeof queryKey
	>({
		queryKey,
		queryFn: streamedQuery<Part, Conversation, typeof queryKey>({
			refetchMode: "append",
			initialValue: NOTHING,
			reducer: append,
			streamFn: ({ client: queryClient, signal }) =>
				partsAfter(
					queryClient.getQueryData<Conversation>(queryKey)?.next,
					(cursor) =>
						unwrapSdk(
							getRunAtif({
								client,
								path: { id: run },
								query: { cursor },
								signal,
							}),
							zGetRunAtifResponse,
						),
				),
		}),
		// To compare hundreds of megabytes costs more than it saves.
		structuralSharing: false,
		refetchInterval: ({ state }) =>
			state.data?.isComplete ? false : REFRESH_INTERVAL_MS,
	});
}
