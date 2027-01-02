import { toDisplayableError } from "@geonosis/logic/errors";
import { openDecisionsQueryOptions } from "@geonosis/logic/issues";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { useQuery } from "@tanstack/react-query";
import { useApiClient } from "../use-api-client";

/** Says that the page does not know what waits for the person. */
export function WaitingError() {
	const { data, error, refetch } = useQuery(
		openDecisionsQueryOptions(useApiClient()),
	);
	if (data || !error) return null;
	return (
		<QueryError
			error={toDisplayableError(error)}
			onRetry={() => void refetch()}
		/>
	);
}
