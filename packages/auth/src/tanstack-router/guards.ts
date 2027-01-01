import type { Client } from "@geonosis/api/client";
import { findSession, type Session } from "@geonosis/logic/session";
import type { QueryClient } from "@tanstack/react-query";
import { type ParsedLocation, redirect } from "@tanstack/react-router";
import { AUTH_PATHS } from "../paths";

/** What the context of the router has to hold. */
interface GuardContext {
	client: Client;
	queryClient: QueryClient;
}

/** The `beforeLoad` of a route that needs a sign-in. */
export async function requireSession({
	context: { client, queryClient },
	location,
}: {
	context: GuardContext;
	location: ParsedLocation;
}): Promise<{ session: Session }> {
	const session = await findSession(client, queryClient);
	if (session === null) {
		throw redirect({
			to: AUTH_PATHS.signIn,
			search: { return_to: location.href },
			replace: true,
		});
	}
	return { session };
}

/** The `beforeLoad` of the sign-in page. Who is signed in goes on, to `home` by default. */
export function requireNobody(home: string) {
	return async ({
		context: { client, queryClient },
		search,
	}: {
		context: GuardContext;
		search: { return_to?: string };
	}): Promise<void> => {
		if ((await findSession(client, queryClient)) !== null) {
			throw redirect({ href: search.return_to ?? home, replace: true });
		}
	};
}
