import { openDecisionsQueryOptions } from "@geonosis/logic/issues";
import { Text } from "@geonosis/ui/components/text";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

export function WaitingCount() {
	const { client } = useRouter().options.context;
	const { data } = useQuery(openDecisionsQueryOptions(client));
	const count = data?.items.length ?? 0;
	return count === 0 ? null : (
		<Text as="span" size="caption" tone="muted" tabular>
			{count}
		</Text>
	);
}
