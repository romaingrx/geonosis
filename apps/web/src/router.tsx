import { INTENT_PRELOAD_DELAY_MS } from "@geonosis/ui/constants";
import { createRouter, type RouterHistory } from "@tanstack/react-router";
import type { Destination } from "./commands/destination";
import { LoadError } from "./components/load-error";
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
		// The build puts the `errorComponent` of a route in a file of its own,
		// which cannot load when the browser is offline.
		defaultErrorComponent: LoadError,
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

	interface StaticDataRouteOption {
		/** Required, so that no page is missing from the palette by accident. */
		destination: Destination | null;
	}
}
