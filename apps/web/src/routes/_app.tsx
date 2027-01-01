import { isNotSignedInError } from "@geonosis/logic/errors";
import { sessionQueryOptions } from "@geonosis/logic/session";
import { AppCommands } from "@geonosis/ui/commands";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { catalog } from "../commands/catalog";
import { DestinationCommands } from "../commands/destination-commands";
import { ListHighlights } from "../commands/list-highlights";
import { StartError } from "../components/start-error";
import { SignOutCommand } from "../features/session/sign-out-command";
import { AppFrame } from "../frame/app-frame";

/** Every page that needs a sign-in. */
export const Route = createFileRoute("/_app")({
	staticData: { destination: null },
	beforeLoad: async ({ context: { client, queryClient }, location }) => {
		try {
			const session = await queryClient.query({
				...sessionQueryOptions(client),
				staleTime: "static",
			});
			return { session };
		} catch (error) {
			if (!isNotSignedInError(error)) throw error;
			throw redirect({
				to: "/sign-in",
				search: { return_to: location.href },
				replace: true,
			});
		}
	},
	component: AppLayout,
	errorComponent: StartError,
});

function AppLayout() {
	const { client, session } = Route.useRouteContext();
	return (
		<AppCommands globalScope={catalog.global}>
			<DestinationCommands />
			{session.way !== "nothing" && <SignOutCommand client={client} />}
			<ListHighlights>
				<AppFrame session={session}>
					<Outlet />
				</AppFrame>
			</ListHighlights>
		</AppCommands>
	);
}
