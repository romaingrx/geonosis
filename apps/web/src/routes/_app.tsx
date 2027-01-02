import { requireSession } from "@geonosis/auth/tanstack-router";
import { refreshOnSignals } from "@geonosis/logic/events";
import { AppCommands } from "@geonosis/ui/commands";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useEffect } from "react";
import { catalog } from "../commands/catalog";
import { DestinationCommands } from "../commands/destination-commands";
import { ListHighlights } from "../commands/list-highlights";
import { StartError } from "../components/start-error";
import { useDraftsStore } from "../features/issues/answers/drafts";
import { SignOutCommand } from "../features/session/sign-out-command";
import { AppFrame } from "../frame/app-frame";
import { useApiClient } from "../use-api-client";

/** Every page that needs a sign-in. */
export const Route = createFileRoute("/_app")({
	staticData: { destination: null },
	beforeLoad: requireSession,
	component: AppLayout,
	errorComponent: StartError,
});

function AppLayout() {
	const { session } = Route.useRouteContext();
	const forgetDrafts = useDraftsStore((state) => state.clear);
	const client = useApiClient();
	const queryClient = useQueryClient();
	// oxlint-disable-next-line effects/no-direct-effect -- the server tells of changes outside React.
	useEffect(() => refreshOnSignals(client, queryClient), [client, queryClient]);
	return (
		<AppCommands globalScope={catalog.global}>
			<DestinationCommands />
			{session.way !== "nothing" && <SignOutCommand forget={forgetDrafts} />}
			<ListHighlights>
				<AppFrame session={session}>
					<Outlet />
				</AppFrame>
			</ListHighlights>
		</AppCommands>
	);
}
