import {
	type Decision,
	type Issue,
	issueCodeQueryOptions,
} from "@geonosis/logic/issues";
import { useQuery } from "@tanstack/react-query";
import { useApiClient } from "../../../use-api-client";
import { CodeContent } from "./code-content";
import { CodeFailure } from "./code-failure";
import { CodeSkeleton } from "./code-skeleton";
import { useCodeCommands } from "./use-code-commands";

interface CodePageProps {
	issue: Issue;
	/** The question about the merge of this code. */
	decision: Decision["id"];
	/** The number of the part to show, from 1. */
	part: number;
}

/** Reads what a merge changes, and answers it there. */
export function CodePage({ issue, decision, part }: CodePageProps) {
	const client = useApiClient();
	const { data, error, refetch } = useQuery(
		issueCodeQueryOptions(client, issue.number, decision),
	);
	useCodeCommands(issue.number);
	if (data) {
		return (
			<CodeContent
				issue={issue}
				decision={decision}
				parts={data.parts}
				part={part}
			/>
		);
	}
	if (error) {
		return (
			<CodeFailure issue={issue} error={error} onRetry={() => void refetch()} />
		);
	}
	return <CodeSkeleton />;
}
