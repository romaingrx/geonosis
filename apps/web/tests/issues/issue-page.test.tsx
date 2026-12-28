import { createClient } from "@geonosis/api/client";
import { operations } from "@geonosis/api/contract";
import { handleGetIssue } from "@geonosis/api/msw";
import { setupMswServer } from "@geonosis/api/testing/node";
import { createTestQueryClient } from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { createMemoryHistory } from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { App } from "../../src/app";
import { createAppRouter } from "../../src/router";

const server = setupMswServer({ operations });

function open(path: string) {
	const router = createAppRouter(
		{
			client: createClient({ baseUrl: "http://geonosis.test" }),
			queryClient: createTestQueryClient(),
		},
		createMemoryHistory({ initialEntries: [path] }),
	);
	return render(<App router={router} />);
}

const ISSUE = { number: 7, title: "Draw the map", state: "build" } as const;

describe("the page of an issue", () => {
	it("shows the title, the number and the state", async () => {
		server.use(
			handleGetIssue(({ params }) =>
				HttpResponse.json({ ...ISSUE, number: Number(params.number) }),
			),
		);
		const { container } = open("/issues/7");
		expect(
			await screen.findByRole("heading", { name: "Draw the map" }),
		).toBeVisible();
		expect(screen.getByText("#7")).toBeVisible();
		expect(screen.getByText("Build")).toBeVisible();
		await expectNoAxeViolations(container);
	});

	it("says that an unknown issue does not exist", async () => {
		server.use(
			handleGetIssue(() =>
				HttpResponse.json(
					{ code: "issue_not_found", message: "there is no issue 8" },
					{ status: 404 },
				),
			),
		);
		open("/issues/8");
		expect(
			await screen.findByRole("heading", { name: "Page not found" }),
		).toBeVisible();
	});

	it("refuses an address that holds no issue number, without a request", async () => {
		open("/issues/first");
		expect(
			await screen.findByRole("heading", { name: "Page not found" }),
		).toBeVisible();
	});

	it("does not talk about a change when the network fails", async () => {
		server.use(handleGetIssue(() => HttpResponse.error()));
		open("/issues/7");
		expect(
			await screen.findByText("Check your connection, then try again."),
		).toBeVisible();
		expect(screen.queryByText(/last change/)).toBeNull();
	});

	it("shows a failure when a proxy answers with its own page", async () => {
		server.use(
			handleGetIssue(
				() =>
					new Response("<html></html>", {
						headers: { "content-type": "text/html" },
					}),
			),
		);
		open("/issues/7");
		expect(await screen.findByText("Request failed (HTTP 200).")).toBeVisible();
	});

	it("loads again after a server failure", async () => {
		server.use(
			handleGetIssue(() =>
				HttpResponse.json(
					{ code: "internal", message: "the server failed" },
					{ status: 500 },
				),
			),
		);
		open("/issues/7");
		const retry = await screen.findByRole("button", { name: "Retry" });
		server.use(handleGetIssue({ body: ISSUE }));
		await userEvent.click(retry);
		expect(
			await screen.findByRole("heading", { name: "Draw the map" }),
		).toBeVisible();
	});
});
