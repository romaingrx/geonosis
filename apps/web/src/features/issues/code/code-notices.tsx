import { toDisplayableError } from "@geonosis/logic/errors";
import {
	type Decision,
	issueChangeQueryOptions,
	type PartCode,
} from "@geonosis/logic/issues";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { useQuery } from "@tanstack/react-query";
import { useApiClient } from "../../../use-api-client";
import { UnsentDrafts } from "../answers/unsent-drafts";
import { NewerCode } from "./newer-code";

interface CodeNoticesProps {
	issue: number;
	/** The question of this page. */
	shown: Decision["id"];
	parts: ReadonlyArray<PartCode>;
}

/** What a person must know about the questions of the issue before they answer
 *  here. */
export function CodeNotices({ issue, shown, parts }: CodeNoticesProps) {
	const client = useApiClient();
	const { data, error, refetch } = useQuery(
		issueChangeQueryOptions(client, issue),
	);
	if (data) {
		return (
			<>
				<NewerCode
					decisions={data.decisions}
					shown={shown}
					code={parts.map(({ difference }) => difference)}
				/>
				<UnsentDrafts
					issue={issue}
					decisions={data.decisions}
					className="border-b px-4 py-3 md:px-6"
				/>
			</>
		);
	}
	if (error) {
		return (
			<QueryError
				className="m-4 w-auto"
				error={toDisplayableError(error)}
				onRetry={() => void refetch()}
			/>
		);
	}
	return null;
}
