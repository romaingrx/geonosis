import { isNotSignedInError } from "@geonosis/logic/errors";
import { forgetSession } from "@geonosis/logic/session";
import type { QueryClient } from "@tanstack/react-query";

/** Runs `onEnd` once when a request of a page finds that the session is over. */
export function watchEndOfSession(
	queryClient: QueryClient,
	onEnd: () => void,
): void {
	queryClient.getQueryCache().subscribe((event) => {
		if (event.type !== "updated" || event.action.type !== "error") return;
		if (!isNotSignedInError(event.action.error)) return;
		if (forgetSession(queryClient)) onEnd();
	});
}
