import {
	conversationQueryOptions,
	turnsOf,
} from "@geonosis/logic/conversations";
import { isAtWork, type Run } from "@geonosis/logic/issues";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useApiClient } from "../../../use-api-client";

/** Whether core has something of it that a person may read. */
export const isReadable = ({ conversation }: Run) =>
	conversation?.state === "complete" || conversation?.state === "incomplete";

/** The turns of a run, which grow while the agent works. */
export function useRunConversation(run: Run) {
	const options = conversationQueryOptions(useApiClient(), run.id);
	const { data, ...query } = useQuery(
		isReadable(run) ? options : { ...options, queryFn: skipToken },
	);
	const isOver = data?.isComplete === true || !isAtWork(run);
	return {
		...query,
		conversation: data,
		turns: turnsOf(data?.records ?? [], isOver),
		isOver,
	};
}
