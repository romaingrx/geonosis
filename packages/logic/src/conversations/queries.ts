import type { Client } from "@geonosis/api/client";
import { getRunAtif } from "@geonosis/api/sdk";
import type { AtifPage, AtifRecord } from "@geonosis/api/types";
import { zGetRunAtifResponse } from "@geonosis/api/zod";
import { sdkGrowingQuery } from "../clients";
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

const NOTHING: Conversation = {
	records: [],
	next: undefined,
	isLoaded: false,
	isComplete: false,
	isCurrent: true,
};

const isEnd = (record: AtifRecord | undefined) =>
	record?.type === "extension" && record.extension.data["kind"] === "end";

function withPage(
	{ records: before }: Conversation,
	page: AtifPage,
): Conversation {
	const records = page.items.length === 0 ? before : [...before, ...page.items];
	return {
		records,
		next: page.next,
		isLoaded: page.items.length === 0,
		isComplete: isEnd(records.at(-1)),
		isCurrent: page.is_current,
	};
}

/** The conversation of a run. It asks only for what is new, until its end. */
export function conversationQueryOptions(client: Client, run: string) {
	return sdkGrowingQuery({
		queryKey: conversationKeys.run(run),
		schema: zGetRunAtifResponse,
		send: (cursor, signal) =>
			getRunAtif({ client, path: { id: run }, query: { cursor }, signal }),
		start: NOTHING,
		add: withPage,
		// To compare hundreds of megabytes costs more than it saves.
		structuralSharing: false,
		refetchInterval: ({ state }) =>
			state.data?.isComplete ? false : REFRESH_INTERVAL_MS,
	});
}
