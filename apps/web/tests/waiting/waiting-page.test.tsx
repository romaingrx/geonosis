import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
	handleListOpenDecisions,
} from "@geonosis/api/msw";
import type { OpenDecision } from "@geonosis/logic/issues";
import { errorResponse, makeIssue } from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { setupApp } from "../app";
import { NO_CHANGE } from "../issues/no-change";

const { server, openApp } = setupApp();

const GOAL: OpenDecision = {
	id: "01a2d2bb-297a-7a39-859c-844deacd12d5",
	topic: "goal",
	question: "Do you want this goal as it is now?",
	goal: 3,
	issue: makeIssue({ number: 7, title: "Draw the `map`", goal: 3 }),
	asked_at: "2026-12-29T10:00:00Z",
};
const MERGE: OpenDecision = {
	id: "01a2d2bb-2997-7cd6-b064-625c4d2e3e78",
	topic: "merge",
	question: "Can these commits go to main?",
	goal: null,
	issue: makeIssue({ number: 8, title: "Fold constants", product: "shop" }),
	asked_at: "2026-12-30T10:00:00Z",
};

const wait = (...items: OpenDecision[]) =>
	server.use(handleListOpenDecisions({ body: { items } }));

describe("the page of what waits for a person", () => {
	it("lists the questions of all issues by product", async () => {
		wait(GOAL, MERGE);
		const { container } = openApp("/waiting");
		const list = within(await screen.findByRole("list", { name: "poggle 1" }));
		const rows = list.getAllByRole("listitem");
		expect(rows).toHaveLength(1);
		expect(rows[0]).toHaveTextContent("Do you want this goal as it is now?");
		expect(rows[0]).toHaveTextContent("Goal 3 · Draw the map");
		expect(screen.getByRole("list", { name: "shop 1" })).toHaveTextContent(
			"#8 Fold constants",
		);
		await expectNoAxeViolations(container);
	});

	it("opens the issue that asks, with the keys too", async () => {
		const user = userEvent.setup();
		wait(GOAL, MERGE);
		server.use(
			handleGetIssue({ body: MERGE.issue }),
			handleGetIssueChange({ body: NO_CHANGE }),
			handleGetIssueHistory({ body: { items: [], next: null } }),
		);
		const { router } = openApp("/waiting");
		await screen.findByRole("list", { name: "shop 1" });
		await user.keyboard("jj{Enter}");
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/issues/8"),
		);
	});

	it("says when nothing waits", async () => {
		openApp("/waiting");
		expect(await screen.findByText("Nothing waits for you")).toBeVisible();
	});
});

describe("the number in the sidebar", () => {
	it("counts the questions, and nothing when none waits", async () => {
		wait(GOAL, MERGE);
		const { queryClient } = openApp("/waiting");
		const nav = within(
			await screen.findByRole("navigation", { name: "Pages" }),
		);
		expect(
			await nav.findByRole("link", { name: "Waiting for you 2" }),
		).toBeVisible();
		wait();
		await queryClient.refetchQueries();
		expect(
			await nav.findByRole("link", { name: "Waiting for you" }),
		).toBeVisible();
	});

	it("leaves the page alone when the count does not load", async () => {
		server.use(handleListOpenDecisions(() => errorResponse("internal")));
		openApp("/settings/preferences");
		expect(
			await screen.findByRole("heading", { name: "Preferences" }),
		).toBeVisible();
	});
});
