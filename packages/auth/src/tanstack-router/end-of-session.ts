import { isNotSignedInError } from "@geonosis/logic/errors";
import { forgetSession } from "@geonosis/logic/session";
import type { QueryClient } from "@tanstack/react-query";
import type { AnyRouter } from "@tanstack/react-router";
import { AUTH_PATHS } from "../paths";

/** Opens the sign-in page once when a read or a save finds that the session is over. */
export function openSignInAtEndOfSession(
	queryClient: QueryClient,
	router: AnyRouter,
): void {
	const check = (error: unknown) => {
		if (!isNotSignedInError(error) || !forgetSession(queryClient)) return;
		// Not through a guard, because a redirect leaves a form without asking.
		void router.navigate({
			to: AUTH_PATHS.signIn,
			search: { return_to: router.state.location.href },
			replace: true,
		});
	};
	queryClient.getQueryCache().subscribe((event) => {
		if (event.type === "updated" && event.action.type === "error")
			check(event.action.error);
	});
	queryClient.getMutationCache().subscribe((event) => {
		if (event.type === "updated" && event.action.type === "error")
			check(event.action.error);
	});
}
