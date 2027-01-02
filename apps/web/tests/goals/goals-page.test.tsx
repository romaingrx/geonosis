import {
	handleGetGoal,
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
	handleListGoals,
	handleListIssues,
	handleListMaps,
	handleListOpenDecisions,
	handleListVersions,
} from "@geonosis/api/msw";
import { heldResponse } from "@geonosis/api/testing";
import type { GoalSummary } from "@geonosis/logic/goals";
import type { Issue, OpenDecision } from "@geonosis/logic/issues";
import { errorResponse, makeGoal, makeIssue } from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { setupApp } from "../app";
import { NO_CHANGE } from "../issues/no-change";

const { server, openApp } = setupApp();

const goal = (
	number: number,
	fields: Partial<GoalSummary> = {},
): GoalSummary => ({
	number,
	product: "poggle",
	owner: "ada",
	outcome: `Outcome ${number}`,
	horizon: "now",
	issues: 0,
	closed: 0,
	...fields,
});

const issue = (number: number, fields: Partial<Issue> = {}) =>
	makeIssue({ number, title: `Issue ${number}`, goal: 3, ...fields });

const listGoals = (...items: GoalSummary[]) =>
	server.use(handleListGoals({ body: { items, next: null } }));

const listIssues = (...items: Issue[]) =>
	server.use(handleListIssues({ body: { items, next: null } }));

const question = (fields: Partial<OpenDecision>): OpenDecision => ({
	id: "01a2d2bb-297a-7a39-859c-844deacd12d5",
	topic: "merge",
	question: "Can these commits go to main?",
	goal: null,
	issue: issue(7),
	asked_at: "2026-12-29T10:00:00Z",
	...fields,
});

const wait = (...items: OpenDecision[]) =>
	server.use(handleListOpenDecisions({ body: { items } }));

const row = (name: string) =>
	screen.findByRole("link", { name: new RegExp(name) });

/** Whether the page does with a key what the browser does. */
const isLeft = (key: string) => fireEvent.keyDown(document.body, { key });

const rowsOf = (name: string) =>
	within(screen.getByRole("list", { name }))
		.getAllByRole("listitem")
		.map(({ textContent }) => textContent);

beforeEach(() => {
	server.use(
		handleGetGoal(({ params }) =>
			HttpResponse.json(makeGoal({ number: Number(params.number) })),
		),
		handleListVersions({ body: { items: [] } }),
		handleGetIssue(({ params }) =>
			HttpResponse.json(issue(Number(params.number))),
		),
		handleGetIssueChange({ body: NO_CHANGE }),
		handleGetIssueHistory({ body: { items: [], next: null } }),
	);
	listIssues();
});

describe("the page with all goals", () => {
	it("says how far each goal is, in groups by time", async () => {
		listGoals(
			goal(4, { horizon: "later" }),
			goal(3, { issues: 4, closed: 1 }),
			goal(2, { issues: 2, closed: 2 }),
		);
		const { container } = openApp("/goals");
		await row("Outcome 3");
		expect(rowsOf("Now 2")).toEqual([
			"Outcome 3poggle1 of 4 closed",
			"Outcome 2poggle2 of 2 closed",
		]);
		expect(rowsOf("Later 1")).toEqual(["Outcome 4poggleNo issues"]);
		expect(screen.queryByRole("list", { name: /^Next/ })).toBeNull();
		expect(document.title).toBe("Goals · Geonosis");
		await expectNoAxeViolations(container);
	});

	it("marks a goal when it or one of its issues waits for the person", async () => {
		listGoals(goal(4), goal(3), goal(2));
		wait(
			question({ topic: "goal", goal: 4, issue: issue(9, { goal: null }) }),
			question({ id: "01a2d2bb-2997-7cd6-b064-625c4d2e3e78" }),
		);
		openApp("/goals");
		await waitFor(() =>
			expect(rowsOf("Now 3")).toEqual([
				"Outcome 4Waits for youpoggleNo issues",
				"Outcome 3Waits for youpoggleNo issues",
				"Outcome 2poggleNo issues",
			]),
		);
	});

	it("says that it does not know what waits", async () => {
		const user = userEvent.setup();
		listGoals(goal(3));
		server.use(handleListOpenDecisions(() => errorResponse("internal")));
		openApp("/goals");
		const retry = await screen.findByRole("button", { name: "Retry" });
		expect(await row("Outcome 3")).toBeVisible();
		wait(question({}));
		await user.click(retry);
		expect(await screen.findByText("Waits for you")).toBeVisible();
		expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
	});

	it("loads the next page", async () => {
		server.use(
			handleListGoals(({ request }) =>
				HttpResponse.json(
					new URL(request.url).searchParams.has("cursor")
						? { items: [goal(1)], next: null }
						: { items: [goal(2)], next: "older" },
				),
			),
		);
		openApp("/goals");
		const more = await screen.findByRole("button", { name: "Load more" });
		// The count of a group is not known before the last page.
		expect(screen.getByRole("list", { name: "Now" })).toBeVisible();
		await userEvent.click(more);
		expect(await row("Outcome 1")).toBeVisible();
		expect(screen.getByRole("list", { name: "Now 2" })).toBeVisible();
	});

	it("leads to a new goal when there is none", async () => {
		const user = userEvent.setup();
		server.use(handleListMaps({ body: { items: [], next: null } }));
		listGoals();
		const { router } = openApp("/goals");
		expect(await screen.findByText("No goals yet")).toBeVisible();
		await user.click(screen.getByRole("button", { name: /New goal/ }));
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/goals/new"),
		);
	});

	it("opens a new goal with N G", async () => {
		const user = userEvent.setup();
		server.use(handleListMaps({ body: { items: [], next: null } }));
		listGoals(goal(3));
		const { router } = openApp("/goals");
		await row("Outcome 3");
		await user.keyboard("ng");
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/goals/new"),
		);
	});

	it("loads again after a failure", async () => {
		server.use(handleListGoals(() => errorResponse("internal")));
		openApp("/goals");
		const retry = await screen.findByRole("button", { name: "Retry" });
		listGoals(goal(3));
		await userEvent.click(retry);
		expect(await row("Outcome 3")).toBeVisible();
	});

	it("opens with G G, and its keys open a goal and come back to its row", async () => {
		const user = userEvent.setup();
		listGoals(goal(4), goal(3));
		const { router } = openApp("/issues");
		await screen.findByText("No issues yet");
		await user.keyboard("gg");
		await row("Outcome 4");
		await user.keyboard("jj{Enter}");
		await screen.findByRole("heading", { name: "Constants are folded" });
		expect(router.state.location.pathname).toBe("/goals/3");
		await user.keyboard("{Escape}");
		await waitFor(async () => expect(await row("Outcome 3")).toHaveFocus());
	});
});

describe("the issues on the page of a goal", () => {
	it("are the issues of this goal, with their state", async () => {
		const asked = new Set<string | null>();
		server.use(
			handleListIssues(({ request }) => {
				asked.add(new URL(request.url).searchParams.get("goal"));
				return HttpResponse.json({
					items: [issue(8, { state: "ship" }), issue(7)],
					next: null,
				});
			}),
		);
		wait(question({}));
		const { container } = openApp("/goals/3");
		await row("Issue 7");
		await waitFor(() =>
			expect(rowsOf("Issues")).toEqual([
				"#8Issue 8Ship",
				"#7Issue 7Waits for youBuild",
			]),
		);
		expect([...asked]).toEqual(["3"]);
		expect(screen.getByText("0 of 2 closed")).toBeVisible();
		expect(await row("Can these commits go to main")).toHaveAttribute(
			"href",
			"/issues/7",
		);
		await expectNoAxeViolations(container);
	});

	it("are missing without a word about the rest of the page", async () => {
		server.use(handleListIssues(() => errorResponse("internal")));
		openApp("/goals/3");
		await screen.findByRole("heading", { name: "Constants are folded" });
		const retry = await screen.findByRole("button", { name: "Retry" });
		listIssues();
		await userEvent.click(retry);
		expect(await screen.findByText("No issues yet")).toBeVisible();
	});

	it("do not hold the page back while they load", async () => {
		const answer = heldResponse();
		server.use(handleListIssues(() => answer.promise));
		openApp("/goals/3");
		await screen.findByRole("heading", { name: "Constants are folded" });
		expect(screen.queryByText("No issues yet")).toBeNull();
		answer.resolve(Response.json({ items: [issue(7)], next: null }));
		expect(await row("Issue 7")).toBeVisible();
	});

	it("open with the keys of a list, next to the keys of the goal", async () => {
		const user = userEvent.setup();
		listIssues(issue(8), issue(7));
		const { router } = openApp("/goals/3");
		await row("Issue 7");
		await user.keyboard("jj{Enter}");
		await screen.findByRole("heading", { name: "Issue 7" });
		await router.navigate({ to: "/goals/$number", params: { number: 3 } });
		await waitFor(async () => expect(await row("Issue 7")).toHaveFocus());
		await user.keyboard("e");
		expect(
			await screen.findByRole("textbox", { name: "Outcome" }),
		).toHaveFocus();
	});

	it("take the focus back also when they load late", async () => {
		const user = userEvent.setup();
		listIssues(issue(8), issue(7));
		const { router, queryClient } = openApp("/goals/3");
		await row("Issue 7");
		await user.keyboard("jj{Enter}");
		await screen.findByRole("heading", { name: "Issue 7" });
		queryClient.clear();
		const answer = heldResponse();
		server.use(handleListIssues(() => answer.promise));
		await router.navigate({ to: "/goals/$number", params: { number: 3 } });
		await screen.findByRole("heading", { name: "Constants are folded" });
		answer.resolve(Response.json({ items: [issue(8), issue(7)], next: null }));
		await waitFor(async () => expect(await row("Issue 7")).toHaveFocus());
	});

	it("leave the arrow keys to the page", async () => {
		listIssues(issue(7));
		openApp("/goals/3");
		await row("Issue 7");
		expect(isLeft("ArrowDown")).toBe(true);
		expect(isLeft("ArrowUp")).toBe(true);
		expect(await row("Issue 7")).not.toHaveFocus();
		expect(isLeft("j")).toBe(false);
		expect(await row("Issue 7")).toHaveFocus();
	});

	it("leave the focus alone when the editor of the goal closes", async () => {
		const user = userEvent.setup();
		listIssues(issue(7));
		const { router } = openApp("/issues/7");
		await screen.findByRole("heading", { name: "Issue 7" });
		await router.navigate({ to: "/goals/$number", params: { number: 3 } });
		await user.hover(await row("Issue 7"));
		await user.keyboard("e");
		await screen.findByRole("textbox", { name: "Outcome" });
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		expect(await row("Issue 7")).not.toHaveFocus();
	});
});
