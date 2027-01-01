import { AppCommands } from "@geonosis/ui/commands";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { catalog } from "../commands/catalog";
import { DestinationCommands } from "../commands/destination-commands";
import { ListHighlights } from "../commands/list-highlights";
import { NotFound } from "../components/not-found";
import { useDraftsGuard } from "../features/issues/answers/drafts";
import { AppFrame } from "../frame/app-frame";
import type { RouterContext } from "../router-context";

export const Route = createRootRouteWithContext<RouterContext>()({
	staticData: { destination: null },
	component: Root,
	notFoundComponent: NotFound,
});

function Root() {
	useDraftsGuard();
	return (
		<AppCommands globalScope={catalog.global}>
			<DestinationCommands />
			<ListHighlights>
				<AppFrame>
					<Outlet />
				</AppFrame>
			</ListHighlights>
		</AppCommands>
	);
}
