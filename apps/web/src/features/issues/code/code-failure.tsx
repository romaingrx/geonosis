import { type RequestError, toDisplayableError } from "@geonosis/logic/errors";
import type { Issue } from "@geonosis/logic/issues";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { CodeHeader } from "./code-header";

interface CodeFailureProps {
	issue: Issue;
	error: RequestError;
	onRetry: () => void;
}

/** In the place of code that could not be loaded. */
export function CodeFailure({ issue, error, onRetry }: CodeFailureProps) {
	return (
		<>
			<CodeHeader title={issue.title} />
			<QueryError
				className="m-4 w-auto"
				error={toDisplayableError(error)}
				onRetry={onRetry}
			/>
		</>
	);
}
