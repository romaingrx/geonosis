import {
	handleCreateIssue,
	handleGetGoal,
	handleGetIssueChange,
	handleGetIssueHistory,
	handleListGoals,
	handleListIssues,
	handleListVersions,
} from "@geonosis/api/msw";
import type { NewIssue } from "@geonosis/logic/issues";
import { errorResponse, makeGoal, makeIssue } from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { CONTENT_ID } from "../../src/components/content";
import { setupApp } from "../app";
import { NO_CHANGE } from "../issues/no-change";

const { server, openApp } = setupApp();

const GOAL = makeGoal();

beforeEach(() =>
	server.use(
		handleListVersions({ body: { items: [] } }),
		handleListIssues({ body: { items: [], next: null } }),
	),
);

/** The server opens issue 8, and `sent` holds what the page asked for. */
function takeIssues() {
	const sent: NewIssue[] = [];
	server.use(
		handleCreateIssue(async ({ request }) => {
			const issue = await request.json();
			sent.push(issue);
			return HttpResponse.json(
				makeIssue({ number: 8, title: issue.title, goal: GOAL.number }),
				{ status: 201 },
			);
		}),
		handleGetIssueChange({ body: NO_CHANGE }),
		handleGetIssueHistory({ body: { items: [], next: null } }),
	);
	return sent;
}

describe("the page of a goal", () => {
	it("shows everything that the goal says", async () => {
		server.use(handleGetGoal({ body: GOAL }));
		const { container } = openApp("/goals/3");
		expect(
			await screen.findByRole("heading", { name: "Constants are folded" }),
		).toBeVisible();
		expect(screen.getByText("Goal 3")).toBeVisible();
		const bar = await screen.findByRole("navigation", { name: "Breadcrumb" });
		expect(bar).toHaveTextContent("GoalsGoal 3 Constants are folded");
		const content = document.getElementById(CONTENT_ID);
		for (const name of [/^Edit goal/, /^New issue/])
			expect(content).not.toContainElement(
				screen.getByRole("button", { name }),
			);
		const page = screen.getByRole("main");
		expect(page).toHaveTextContent(/Owner.*ada·Productpoggle/);
		expect(page).toHaveTextContent("RoadmapNow");
		expect(page).toHaveTextContent("Programs start faster");
		expect(page).toHaveTextContent("poggle build --fold");
		const criteria = within(
			screen.getByRole("list", { name: "Criteria of the goal" }),
		).getAllByRole("listitem");
		expect(criteria.map(({ textContent }) => textContent)).toEqual([
			"1It folds sumsRun fold_sums",
			"2It keeps errorsRead a trace",
		]);
		await expectNoAxeViolations(container);
	});

	it("shows the Markdown of the goal", async () => {
		const text = {
			...GOAL.text,
			outcome: "Add `fold`",
			why: "It is **fast**",
			interface: "- `poggle fold`",
		};
		server.use(handleGetGoal({ body: { ...GOAL, text } }));
		openApp("/goals/3");
		expect((await screen.findByText("fast")).tagName).toBe("STRONG");
		expect(screen.getByText("poggle fold").closest("li")).not.toBeNull();
		expect(screen.getByText("fold").tagName).toBe("CODE");
		await waitFor(() => expect(document.title).toBe("Add fold · Geonosis"));
	});

	it("says that a goal has no interface", async () => {
		const { text } = GOAL;
		server.use(
			handleGetGoal({ body: { ...GOAL, text: { ...text, interface: "" } } }),
		);
		openApp("/goals/3");
		await screen.findByRole("heading", { name: "Interface" });
		expect(screen.getByRole("main")).toHaveTextContent("InterfaceNone");
	});

	it("says that an unknown goal does not exist", async () => {
		server.use(handleGetGoal(() => errorResponse("goal_not_found")));
		openApp("/goals/9");
		expect(
			await screen.findByRole("heading", { name: "Page not found" }),
		).toBeVisible();
	});

	it("opens an issue for this goal with the keyboard", async () => {
		const user = userEvent.setup();
		server.use(handleGetGoal({ body: GOAL }));
		const sent = takeIssues();
		const { router } = openApp("/goals/3");
		await screen.findByRole("heading", { name: "Constants are folded" });
		await user.keyboard("ni");
		expect(
			await screen.findByRole("textbox", { name: "Title of the issue" }),
		).toHaveFocus();
		await user.keyboard("Fold sums{Enter}");
		expect(
			await screen.findByRole("heading", { name: "Fold sums" }),
		).toBeVisible();
		expect(router.state.location.pathname).toBe("/issues/8");
		expect(sent).toEqual([{ title: "Fold sums", product: "poggle", goal: 3 }]);
		expect(screen.getByRole("link", { name: /^Goal 3/ })).toHaveAttribute(
			"href",
			"/goals/3",
		);
	});

	it("keeps the title when the server refuses it", async () => {
		const user = userEvent.setup();
		server.use(
			handleGetGoal({ body: GOAL }),
			handleCreateIssue(() => errorResponse("invalid_title")),
		);
		openApp("/goals/3");
		await user.click(await screen.findByRole("button", { name: "New issue" }));
		await user.keyboard("Fold sums{Enter}");
		expect(await screen.findByText("The error invalid_title.")).toBeVisible();
		expect(
			screen.getByRole("textbox", { name: "Title of the issue" }),
		).toHaveValue("Fold sums");
	});

	it("sends no issue without a title", async () => {
		const user = userEvent.setup();
		server.use(handleGetGoal({ body: GOAL }));
		const sent = takeIssues();
		openApp("/goals/3");
		await user.click(await screen.findByRole("button", { name: "New issue" }));
		await user.keyboard("{Enter}");
		expect(await screen.findByText("This field is required.")).toBeVisible();
		expect(sent).toEqual([]);
	});

	it("goes back to the goals with Escape", async () => {
		const user = userEvent.setup();
		server.use(
			handleGetGoal({ body: GOAL }),
			handleListGoals({ body: { items: [], next: null } }),
		);
		const { router } = openApp("/goals/3");
		await screen.findByRole("heading", { name: "Constants are folded" });
		await user.keyboard("{Escape}");
		await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
	});
});
