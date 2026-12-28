import { createRootRouteWithContext } from "@tanstack/react-router";
import { LoadError } from "../components/load-error";
import { NotFound } from "../components/not-found";
import type { RouterContext } from "../router-context";

export const Route = createRootRouteWithContext<RouterContext>()({
	errorComponent: LoadError,
	notFoundComponent: NotFound,
});
