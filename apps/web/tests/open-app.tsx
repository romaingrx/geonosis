import { createClient } from "@geonosis/api/client";
import { createTestQueryClient } from "@geonosis/logic/testing";
import { createMemoryHistory } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { App } from "../src/app";
import { createAppRouter } from "../src/router";

/** Opens the app at `path`, as a browser does. */
export function openApp(path: string, queryClient = createTestQueryClient()) {
	const router = createAppRouter(
		{
			client: createClient({ baseUrl: "http://geonosis.test" }),
			queryClient,
		},
		createMemoryHistory({ initialEntries: [path] }),
	);
	return { router, ...render(<App router={router} />) };
}
