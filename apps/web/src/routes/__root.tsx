import { AppCommands } from "@geonosis/ui/commands";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { catalog } from "../commands/catalog";
import { NavigationCommands } from "../commands/navigation-commands";
import { NotFound } from "../components/not-found";
import type { RouterContext } from "../router-context";

export const Route = createRootRouteWithContext<RouterContext>()({
	component: Root,
	notFoundComponent: NotFound,
});

function Root() {
	return (
		<AppCommands globalScope={catalog.global}>
			<NavigationCommands />
			<Outlet />
		</AppCommands>
	);
}
