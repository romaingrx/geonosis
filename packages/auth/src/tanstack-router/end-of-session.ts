import { isNotSignedInError } from "@geonosis/logic/errors";
import { forgetSession } from "@geonosis/logic/session";
import type { QueryClient } from "@tanstack/react-query";
import type { AnyRouter } from "@tanstack/react-router";
import { AUTH_PATHS } from "../paths";

/**
 * Opens the sign-in page once when reads or saves find that the session is over. A person can
 * stay for their unsaved words, so a save after that opens it again.
 */
export function openSignInAtEndOfSession(
	queryClient: QueryClient,
	router: AnyRouter,
): void {
	let openedAt = Number.POSITIVE_INFINITY;
	const open = () => {
		if (router.latestLocation.pathname === AUTH_PATHS.signIn) return;
		openedAt = Date.now();
		// Not through a guard, because a redirect leaves a form without asking.
		void router.navigate({
			to: AUTH_PATHS.signIn,
			search: { return_to: router.state.location.href },
			replace: true,
		});
	};
	queryClient.getQueryCache().subscribe((event) => {
		if (event.type !== "updated" || event.action.type !== "error") return;
		if (!isNotSignedInError(event.action.error)) return;
		if (forgetSession(queryClient)) open();
	});
	queryClient.getMutationCache().subscribe((event) => {
		if (event.type !== "updated" || event.action.type !== "error") return;
		if (!isNotSignedInError(event.action.error)) return;
		const isLater = event.mutation.state.submittedAt > openedAt;
		if (forgetSession(queryClient) || isLater) open();
	});
}
