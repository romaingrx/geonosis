import { createClient } from "@geonosis/api/client";
import { operations } from "@geonosis/api/contract";
import {
	handleGetSession,
	handleListDocumentComments,
	handleListOpenDecisions,
} from "@geonosis/api/msw";
import { setupMswServer } from "@geonosis/api/testing/node";
import { makeSession } from "@geonosis/logic/testing";
import {
	createMemoryHistory,
	type RouterHistory,
} from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { onTestFinished } from "vitest";
import { App } from "../src/app";
import { createQueryClient } from "../src/query-client";
import { createAppRouter } from "../src/router";

interface OpenAppOptions {
	/** Send a failed request again, as the app does. A test that does not
	 *  need it would only wait longer. */
	retry?: boolean;
	history?: RouterHistory;
}

/** Opens the app of `main.tsx` at `path`. Only the network is not real. */
function openApp(
	path: string,
	{
		retry = false,
		history = createMemoryHistory({ initialEntries: [path] }),
	}: OpenAppOptions = {},
) {
	const queryClient = createQueryClient();
	if (!retry) {
		const defaults = queryClient.getDefaultOptions();
		queryClient.setDefaultOptions({
			...defaults,
			queries: { ...defaults.queries, retry },
		});
	}
	// This runs after the app unmounts.
	onTestFinished(() => queryClient.clear());
	const router = createAppRouter(
		{
			client: createClient({ baseUrl: "http://geonosis.test" }),
			queryClient,
		},
		history,
	);
	return { router, queryClient, ...render(<App router={router} />) };
}

/** Gives a test file the app and the server that answers it. Ada is signed in. */
export function setupApp() {
	const server = setupMswServer({
		operations,
		handlers: [
			handleGetSession({ body: makeSession() }),
			// The sidebar of every page counts them.
			handleListOpenDecisions({ body: { items: [] } }),
			// A document has none, until a test says otherwise.
			handleListDocumentComments({ body: { items: [] } }),
		],
	});
	return { server, openApp };
}
