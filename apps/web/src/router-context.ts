import type { Client } from "@geonosis/api/client";
import type { QueryClient } from "@tanstack/react-query";

/** What each route loader gets. */
export interface RouterContext {
	client: Client;
	queryClient: QueryClient;
}
