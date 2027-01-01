import type { Client } from "@geonosis/api/client";
import { toDisplayableError } from "@geonosis/logic/errors";
import {
	type Decision,
	type Issue,
	issueCodeQueryOptions,
} from "@geonosis/logic/issues";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { catalog } from "../../../commands/catalog";
import { useDetailCommands } from "../../../commands/use-detail-commands";
import { CodeContent } from "./code-content";
import { CodeHeader } from "./code-header";
import { CodeSkeleton } from "./code-skeleton";

const SCOPE = catalog.scope("issues.code", {
	namespace: "issues.code",
	context: "entityDetail",
});

interface CodePageProps {
	client: Client;
	issue: Issue;
	/** The question about the merge of this code. */
	decision: Decision["id"];
	/** The number of the part to show, from 1. */
	part: number;
}

/** Reads what a merge changes, and answers it there. */
export function CodePage({ client, issue, decision, part }: CodePageProps) {
	const navigate = useNavigate();
	const { data, error, refetch } = useQuery(
		issueCodeQueryOptions(client, issue.number, decision),
	);
	useDetailCommands(SCOPE, {
		back: () =>
			void navigate({
				to: "/issues/$number",
				params: { number: issue.number },
			}),
	});
	if (data) {
		return (
			<CodeContent
				client={client}
				issue={issue}
				decision={decision}
				parts={data.parts}
				part={part}
			/>
		);
	}
	if (error) {
		return (
			<>
				<CodeHeader issue={issue.title} />
				<QueryError
					className="m-4 w-auto"
					error={toDisplayableError(error)}
					onRetry={() => void refetch()}
				/>
			</>
		);
	}
	return <CodeSkeleton />;
}
