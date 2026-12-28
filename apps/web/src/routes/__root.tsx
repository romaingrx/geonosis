import { createRootRouteWithContext } from "@tanstack/react-router";
import { NotFound } from "../components/not-found";
import type { RouterContext } from "../router-context";

export const Route = createRootRouteWithContext<RouterContext>()({
	notFoundComponent: NotFound,
});
