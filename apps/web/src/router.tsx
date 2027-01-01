import { INTENT_PRELOAD_DELAY_MS } from "@geonosis/ui/constants";
import {
	createRouter,
	type LinkProps,
	type RouterHistory,
} from "@tanstack/react-router";
import type { Destination } from "./commands/destination";
import { CONTENT_ID } from "./components/content";
import { LoadError } from "./components/load-error";
import { NotFound } from "./components/not-found";
import { watchEndOfSession } from "./features/session/end-of-session";
import type { RouterContext } from "./router-context";
import { routeTree } from "./routeTree.gen";

export function createAppRouter(
	context: RouterContext,
	history?: RouterHistory,
) {
	// A filter or an open part keeps the page in place, a new page starts at
	// its top. The router asks for the selectors after this event.
	let isNewPage = false;
	const router = createRouter({
		routeTree,
		context,
		history,
		// The build puts the `errorComponent` of a route in a file of its own,
		// which cannot load when the browser is offline.
		defaultErrorComponent: LoadError,
		defaultNotFoundComponent: NotFound,
		defaultPreload: "intent",
		defaultPreloadDelay: INTENT_PRELOAD_DELAY_MS,
		// TanStack Query decides how long data stays fresh.
		defaultPreloadStaleTime: 0,
		scrollRestoration: true,
		scrollToTopSelectors: [
			// oxlint-disable-next-line dom/no-element-search -- the router scrolls from outside React.
			() => (isNewPage ? document.getElementById(CONTENT_ID) : null),
		],
	});
	router.subscribe("onBeforeNavigate", ({ pathChanged }) => {
		isNewPage = pathChanged;
	});
	// Not through the layout, because a redirect leaves a form without asking.
	watchEndOfSession(
		context.queryClient,
		() =>
			void router.navigate({
				to: "/sign-in",
				search: { return_to: router.state.location.href },
				replace: true,
			}),
	);
	return router;
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module "@tanstack/react-router" {
	interface Register {
		router: AppRouter;
	}

	interface StaticDataRouteOption {
		/** Required, so that no page is missing from the palette by accident. */
		destination: Destination | null;
		/** The destination that the page belongs to, when it is not the page. */
		section?: LinkProps["to"];
	}
}
