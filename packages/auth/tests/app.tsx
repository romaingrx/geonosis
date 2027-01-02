import { createClient } from "@geonosis/api/client";
import { operations } from "@geonosis/api/contract";
import { handleGetSession } from "@geonosis/api/msw";
import { setupMswServer } from "@geonosis/api/testing/node";
import { i18n } from "@geonosis/i18n";
import { signInSearchSchema } from "@geonosis/logic/session";
import { createTestQueryClient, makeSession } from "@geonosis/logic/testing";
import { I18nProvider } from "@lingui/react";
import {
	noop,
	type QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
	useRouteContext,
	useSearch,
} from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { onTestFinished } from "vitest";
import { SignInWithGitHub } from "../src/components";
import {
	openSignInAtEndOfSession,
	requireNobody,
	requireSession,
	useSignOut,
} from "../src/tanstack-router";

const client = createClient({ baseUrl: "http://other.test" });

const HOME = "/desk";

/** The smallest app that signs people in, with one page. */
function createOtherRouter(queryClient: QueryClient, path: string) {
	const context = { client, queryClient };
	const root = createRootRoute();
	const signIn = createRoute({
		getParentRoute: () => root,
		path: "/sign-in",
		validateSearch: signInSearchSchema,
		beforeLoad: ({ search }) => requireNobody(HOME)({ context, search }),
		component: SignIn,
	});
	const desk = createRoute({
		getParentRoute: () => root,
		path: "/desk",
		beforeLoad: ({ location }) => requireSession({ context, location }),
		component: Desk,
	});
	return createRouter({
		routeTree: root.addChildren([signIn, desk]),
		history: createMemoryHistory({ initialEntries: [path] }),
	});
}

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof createOtherRouter>;
	}
}

function SignIn() {
	const { return_to, problem } = useSearch({ from: "/sign-in" });
	return (
		<SignInWithGitHub
			app="Other"
			returnTo={return_to ?? HOME}
			problem={problem}
		/>
	);
}

function Desk() {
	const { session } = useRouteContext({ from: "/desk" });
	const signOut = useSignOut(client, noop);
	return (
		<button type="button" onClick={signOut}>
			Sign out {session.login}
		</button>
	);
}

function openApp(path: string) {
	const queryClient = createTestQueryClient();
	onTestFinished(() => queryClient.clear());
	const router = createOtherRouter(queryClient, path);
	openSignInAtEndOfSession(queryClient, router);
	render(
		<I18nProvider i18n={i18n}>
			<QueryClientProvider client={queryClient}>
				<RouterProvider router={router} />
			</QueryClientProvider>
		</I18nProvider>,
	);
	return { router, queryClient };
}

/** Ada is signed in. */
export function setupApp() {
	const server = setupMswServer({
		operations,
		handlers: [handleGetSession({ body: makeSession() })],
	});
	return { server, openApp };
}
