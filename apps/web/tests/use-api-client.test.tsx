import { createClient } from "@geonosis/api/client";
import {
	createMemoryHistory,
	createRootRouteWithContext,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { render, renderHook, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { createQueryClient } from "../src/query-client";
import type { RouterContext } from "../src/router-context";
import { useApiClient } from "../src/use-api-client";

function Server() {
	return <p>{useApiClient().getConfig().baseUrl}</p>;
}

function routerOf(baseUrl: string) {
	return createRouter({
		routeTree: createRootRouteWithContext<RouterContext>()({
			staticData: { destination: null },
			component: Server,
		}),
		context: {
			client: createClient({ baseUrl }),
			queryClient: createQueryClient(),
		},
		history: createMemoryHistory(),
	});
}

it("gives each app its own client", async () => {
	render(
		<>
			<RouterProvider router={routerOf("http://one.test")} />
			<RouterProvider router={routerOf("http://two.test")} />
		</>,
	);

	expect(await screen.findByText("http://one.test")).toBeVisible();
	expect(await screen.findByText("http://two.test")).toBeVisible();
});

it("says what is missing outside the app", () => {
	// React also logs an error that a component throws.
	vi.spyOn(console, "error").mockImplementation(() => {});

	expect(() => renderHook(() => useApiClient())).toThrow(
		"useApiClient needs a RouterProvider above it.",
	);
});
