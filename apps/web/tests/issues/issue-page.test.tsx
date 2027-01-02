import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
	handleMoveIssueSetup,
} from "@geonosis/api/msw";
import { heldResponse } from "@geonosis/api/testing";
import { errorResponse, makeIssue } from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { onlineManager } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { CONTENT_ID } from "../../src/components/content";
import { setupApp } from "../app";
import { findFacts } from "./facts";
import { NO_CHANGE } from "./no-change";

const { server, openApp } = setupApp();

const ISSUE = makeIssue();

beforeEach(() => {
	server.use(handleGetIssueChange({ body: NO_CHANGE }));
	server.use(handleGetIssueHistory({ body: { items: [], next: null } }));
});

describe("the page of an issue", () => {
	it("shows the title, the number and the state", async () => {
		server.use(
			handleGetIssue(({ params }) =>
				HttpResponse.json({ ...ISSUE, number: Number(params.number) }),
			),
		);
		const { container } = openApp("/issues/7");
		expect(
			await screen.findByRole("heading", { name: "Draw the map" }),
		).toBeVisible();
		expect(screen.getByText("#7")).toBeVisible();
		expect(await findFacts("Status")).toHaveTextContent("BuildStep 2 of 5");
		expect(document.getElementById(CONTENT_ID)).not.toContainElement(
			await screen.findByRole("button", { name: /^Edit description/ }),
		);
		expect(document.title).toBe("Draw the map · Geonosis");
		await expectNoAxeViolations(container);
	});

	it("gives the next runs the newest setup", async () => {
		server.use(handleGetIssue({ body: ISSUE }));
		server.use(
			handleGetIssueChange({
				body: { ...NO_CHANGE, setup: { version: 1, newer: 3 } },
			}),
		);
		server.use(
			handleMoveIssueSetup(() => {
				const setup = { version: 3, newer: null };
				server.use(handleGetIssueChange({ body: { ...NO_CHANGE, setup } }));
				return HttpResponse.json(setup);
			}),
		);
		const { container } = openApp("/issues/7");
		expect(await findFacts("Setup of the agents")).toHaveTextContent(
			"Version 1",
		);
		await expectNoAxeViolations(container);
		const move = screen.getByRole("button", { name: "Use version 3" });
		await userEvent.click(move);
		await waitFor(() => expect(move).not.toBeInTheDocument());
		expect(await findFacts("Setup of the agents")).toHaveTextContent(
			/^Version 3$/,
		);
	});

	it("says why the setup did not move", async () => {
		server.use(handleGetIssue({ body: ISSUE }));
		server.use(
			handleGetIssueChange({
				body: { ...NO_CHANGE, setup: { version: 1, newer: 3 } },
			}),
		);
		server.use(handleMoveIssueSetup(() => HttpResponse.error()));
		openApp("/issues/7");
		await userEvent.click(
			await screen.findByRole("button", { name: "Use version 3" }),
		);
		expect(await screen.findByRole("alert")).toBeVisible();
	});

	it("counts no step for a closed issue", async () => {
		server.use(handleGetIssue({ body: makeIssue({ state: "closed" }) }));
		openApp("/issues/7");
		expect(await findFacts("Status")).toHaveTextContent(/^Closed$/);
		// It can also be closed without a change, so it is not green.
		expect(
			(await findFacts("Status")).querySelector("[data-stage]"),
		).toHaveAttribute("data-stage", "ended");
	});

	it("says that it loads until the server answers", async () => {
		const answer = heldResponse();
		server.use(handleGetIssue(() => answer.promise));
		const { container } = openApp("/issues/7");
		// The router waits one second before it shows this page.
		expect(
			await screen.findByRole("status", undefined, { timeout: 3000 }),
		).toHaveTextContent("Loading");
		await expectNoAxeViolations(container);
		answer.resolve(Response.json(ISSUE));
		expect(
			await screen.findByRole("heading", { name: "Draw the map" }),
		).toBeVisible();
		expect(screen.queryByText("Loading")).toBeNull();
	});

	it("says that an unknown issue does not exist", async () => {
		server.use(handleGetIssue(() => errorResponse("issue_not_found")));
		openApp("/issues/8");
		expect(
			await screen.findByRole("heading", { name: "Page not found" }),
		).toBeVisible();
		expect(document.title).toBe("Page not found · Geonosis");
	});

	it("refuses an address that holds no issue number, without a request", async () => {
		openApp("/issues/first");
		expect(
			await screen.findByRole("heading", { name: "Page not found" }),
		).toBeVisible();
	});

	it("does not talk about a change when the network fails", async () => {
		server.use(handleGetIssue(() => HttpResponse.error()));
		openApp("/issues/7");
		expect(
			await screen.findByText("Check your connection, then try again."),
		).toBeVisible();
		expect(screen.queryByText(/last change/)).toBeNull();
		expect(document.title).toBe("The server did not answer. · Geonosis");
	});

	it("shows a failure when the browser is offline", async () => {
		onlineManager.setOnline(false);
		onTestFinished(() => onlineManager.setOnline(true));
		server.use(handleGetIssue(() => HttpResponse.error()));
		openApp("/issues/7", { retry: true });
		// The app sends the request again after one second.
		expect(
			await screen.findByText("The server did not answer.", undefined, {
				timeout: 4000,
			}),
		).toBeVisible();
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
		openApp("/issues/7");
		expect(await screen.findByText("Request failed (HTTP 200).")).toBeVisible();
	});

	it("loads again after a server failure", async () => {
		server.use(handleGetIssue(() => errorResponse("internal")));
		openApp("/issues/7");
		const retry = await screen.findByRole("button", { name: "Retry" });
		server.use(handleGetIssue({ body: ISSUE }));
		await userEvent.click(retry);
		expect(
			await screen.findByRole("heading", { name: "Draw the map" }),
		).toBeVisible();
	});
});
