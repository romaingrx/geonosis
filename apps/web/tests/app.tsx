import { createClient } from "@geonosis/api/client";
import { operations } from "@geonosis/api/contract";
import {
	handleFollowSignals,
	handleGetSession,
	handleListDocumentComments,
	handleListOpenDecisions,
} from "@geonosis/api/msw";
import { setupMswServer } from "@geonosis/api/testing/node";
import type { Signal } from "@geonosis/api/types";
import { QUERY_REFRESH_WINDOW_MS } from "@geonosis/logic/events";
import { makeSession, openSignals } from "@geonosis/logic/testing";
import {
	createMemoryHistory,
	type RouterHistory,
} from "@tanstack/react-router";
import { act, render } from "@testing-library/react";
import { expect, onTestFinished, vi } from "vitest";
import { App } from "../src/app";
import { createQueryClient } from "../src/query-client";
import { createAppRouter } from "../src/router";

const SAVED: Signal = { kind: "saved" };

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
	const signals = openSignals();
	/** Says to the open app that something changed. It needs a fake clock. */
	const tell = async (signal: Signal = SAVED) => {
		await vi.waitFor(() => expect(signals.count).toBe(1));
		await act(async () => {
			signals.send(signal);
			await vi.advanceTimersByTimeAsync(2 * QUERY_REFRESH_WINDOW_MS);
		});
	};
	const server = setupMswServer({
		operations,
		handlers: [
			handleGetSession({ body: makeSession() }),
			handleFollowSignals(() => signals.answer()),
			// The sidebar of every page counts them.
			handleListOpenDecisions({ body: { items: [] } }),
			// A document has none, until a test says otherwise.
			handleListDocumentComments({ body: { items: [] } }),
		],
	});
	const openAlive = (...args: Parameters<typeof openApp>) => {
		const signsOfLife = setInterval(signals.sendSignOfLife, 15_000);
		onTestFinished(() => clearInterval(signsOfLife));
		return openApp(...args);
	};
	return { server, openApp: openAlive, tell };
}
