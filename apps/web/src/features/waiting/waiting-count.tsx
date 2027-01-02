import { openDecisionsQueryOptions } from "@geonosis/logic/issues";
import { Text } from "@geonosis/ui/components/text";
import { useQuery } from "@tanstack/react-query";
import { useApiClient } from "../../use-api-client";

export function WaitingCount() {
	const client = useApiClient();
	const { data } = useQuery(openDecisionsQueryOptions(client));
	const count = data?.items.length ?? 0;
	return count === 0 ? null : (
		<Text as="span" size="caption" tone="muted" tabular>
			{count}
		</Text>
	);
}
