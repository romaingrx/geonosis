import type { Client } from "@geonosis/api/client";
import { getRunMessages, writeMessage } from "@geonosis/api/sdk";
import type {
	Message,
	NewMessage,
	Run,
	RunMessages,
} from "@geonosis/api/types";
import {
	zGetRunMessagesResponse,
	zNewMessage,
	zWriteMessageResponse,
} from "@geonosis/api/zod";
import { mutationOptions, type QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { sdkQuery, unwrapSdk } from "../clients";
import type { RequestError } from "../errors";
import { startsEmpty } from "../forms";
import { isAtWork } from "../issues";
import { conversationKeys } from "./keys";

const REFRESH_INTERVAL_MS = 5000;

export const messageTextSchema = z.object({
	text: startsEmpty(zNewMessage.shape.text),
});

/** What people wrote to the agent of a run. */
export function messagesQueryOptions(
	client: Client,
	run: Pick<Run, "id" | "status">,
) {
	return sdkQuery({
		queryKey: conversationKeys.messages(run.id),
		schema: zGetRunMessagesResponse,
		send: (signal) => getRunMessages({ client, path: { id: run.id }, signal }),
		// The next run can read what this one did not.
		refetchInterval: ({ state }) =>
			isAtWork(run) || state.data?.items.some(({ read }) => read === null)
				? REFRESH_INTERVAL_MS
				: false,
	});
}

/** Send it again with the same id after a failure: it stays one message. */
export function writeMessageMutation(
	client: Client,
	queryClient: QueryClient,
	run: string,
) {
	const queryKey = conversationKeys.messages(run);
	return mutationOptions<Message, RequestError, NewMessage>({
		mutationFn: (body) =>
			unwrapSdk(
				writeMessage({ client, path: { id: run }, body }),
				zWriteMessageResponse,
			),
		onSuccess: (message) =>
			queryClient.setQueryData<RunMessages>(
				queryKey,
				(before) =>
					before && {
						...before,
						items: [
							...before.items.filter(({ id }) => id !== message.id),
							message,
						],
					},
			),
		// After a failure too: the agent may have ended.
		onSettled: () => queryClient.invalidateQueries({ queryKey }),
	});
}
