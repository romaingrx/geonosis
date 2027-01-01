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
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { describe, expect, it, onTestFinished, vi } from "vitest";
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

const QUESTION: OpenDecision = {
	...MERGE,
	id: "01a2d2bb-2998-7cd6-b064-625c4d2e3e78",
	topic: "question",
	question: "Which format do you want?",
	issue: makeIssue({ number: 9, title: "Print a float" }),
	asked_at: "2026-12-31T10:00:00Z",
};

const row = (question: string) =>
	screen.findByRole("link", { name: new RegExp(question) });

const wait = (...items: OpenDecision[]) =>
	server.use(handleListOpenDecisions({ body: { items } }));

describe("the page of what waits for a person", () => {
	it("lists the questions of all products, the oldest first", async () => {
		wait(GOAL, MERGE, QUESTION);
		const { container } = openApp("/waiting");
		const list = within(
			await screen.findByRole("list", { name: "Waiting for you" }),
		);
		const rows = list.getAllByRole("listitem");
		expect(rows).toHaveLength(3);
		expect(rows[0]).toHaveTextContent("Do you want this goal as it is now?");
		expect(rows[0]).toHaveTextContent("Goal 3 · #7 Draw the map");
		expect(rows[0]).toHaveTextContent("poggle");
		expect(rows[1]).toHaveTextContent("#8 Fold constants");
		expect(rows[1]).toHaveTextContent("shop");
		expect(rows[2]).toHaveTextContent("Which format do you want?");
		await expectNoAxeViolations(container);
	});

	it.each([
		["the pointer", (user: UserEvent, link: HTMLElement) => user.click(link)],
		["the keys", (user: UserEvent) => user.keyboard("jjjk{Enter}")],
	])("opens the issue that asks with %s", async (_, choose) => {
		const user = userEvent.setup();
		wait(GOAL, MERGE, QUESTION);
		server.use(
			handleGetIssue({ body: MERGE.issue }),
			handleGetIssueChange({ body: NO_CHANGE }),
			handleGetIssueHistory({ body: { items: [], next: null } }),
		);
		const { router } = openApp("/waiting");
		await choose(user, await row("Can these commits go to main"));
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
	it("counts the questions while they change, and nothing when none waits", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		onTestFinished(() => void vi.useRealTimers());
		wait(GOAL, MERGE);
		openApp("/waiting");
		const nav = within(
			await screen.findByRole("navigation", { name: "Pages" }),
		);
		expect(
			await nav.findByRole("link", { name: "Waiting for you 2" }),
		).toBeVisible();
		wait();
		await vi.advanceTimersByTimeAsync(5000);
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
