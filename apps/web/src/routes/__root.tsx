import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { useDraftsGuard } from "../features/issues/answers/drafts";
import type { RouterContext } from "../router-context";

export const Route = createRootRouteWithContext<RouterContext>()({
	staticData: { destination: null },
	component: Root,
});

function Root() {
	useDraftsGuard();
	return <Outlet />;
}
