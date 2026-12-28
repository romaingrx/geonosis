import { INTENT_PRELOAD_DELAY_MS } from "@geonosis/ui/constants";
import { createRouter, type RouterHistory } from "@tanstack/react-router";
import type { RouterContext } from "./router-context";
import { routeTree } from "./routeTree.gen";

export function createAppRouter(
	context: RouterContext,
	history?: RouterHistory,
) {
	return createRouter({
		routeTree,
		context,
		history,
		defaultPreload: "intent",
		defaultPreloadDelay: INTENT_PRELOAD_DELAY_MS,
		// TanStack Query decides how long data stays fresh.
		defaultPreloadStaleTime: 0,
	});
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module "@tanstack/react-router" {
	interface Register {
		router: AppRouter;
	}
}
