// oxlint-disable-next-line no-restricted-imports -- this is where useApiClient finds the client.
import type { Client } from "@geonosis/api/client";
import type { QueryClient } from "@tanstack/react-query";

/** What each route loader gets. */
export interface RouterContext {
	client: Client;
	queryClient: QueryClient;
}
