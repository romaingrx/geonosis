import { useRouter } from "@tanstack/react-router";
import type { RouterContext } from "./router-context";

/** The client that `createAppRouter` got. A route loader has it in its context. */
export function useApiClient(): RouterContext["client"] {
	const router = useRouter({ warn: false });
	// oxlint-disable-next-line typescript/no-unnecessary-condition -- its type hides that it is null without a provider.
	if (router === null) {
		throw new Error("useApiClient needs a RouterProvider above it.");
	}
	return router.options.context.client;
}
