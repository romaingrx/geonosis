import {
	handleCreateGoal,
	handleCreateIssueWithGoal,
	handleGetIssueChange,
	handleGetIssueHistory,
	handleGetSession,
	handleListIssues,
	handleListMaps,
	handleListVersions,
} from "@geonosis/api/msw";
import type { NewGoal } from "@geonosis/logic/goals";
import type { NewIssueWithGoal } from "@geonosis/logic/issues";
import { errorResponse, makeGoal, makeIssue } from "@geonosis/logic/testing";
import { openCommandPalette } from "@geonosis/ui/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { onlineManager } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { setupApp } from "../app";
import { NO_CHANGE } from "../issues/no-change";

const { server, openApp } = setupApp();

beforeEach(() => server.use(handleListVersions({ body: { items: [] } })));

const maps = (...products: string[]) =>
	handleListMaps({
		body: {
			items: products.map((product) => ({
				product,
				saved_at: "2026-12-29T10:00:00Z",
			})),
			next: null,
		},
	});

/** Answers with `respond`, and keeps what the page sent. */
function takeGoals(respond: () => Response) {
	const sent: NewGoal[] = [];
	server.use(
		handleCreateGoal(async ({ request }) => {
			sent.push(await request.json());
			return respond();
		}),
	);
	return sent;
}

/** The same, for a goal that opens its first issue. */
function takeGoalsWithIssue(respond: () => Response) {
	const sent: NewIssueWithGoal[] = [];
	server.use(
		handleCreateIssueWithGoal(async ({ request }) => {
			sent.push(await request.json());
			return respond();
		}),
		handleGetIssueChange({ body: NO_CHANGE }),
		handleGetIssueHistory({ body: { items: [], next: null } }),
	);
	return sent;
}

const withoutIssue = (user: UserEvent) =>
	user.click(screen.getByRole("switch", { name: "Open the first issue" }));

const field = (name: string) => screen.getByRole("textbox", { name });

async function choose(user: UserEvent, name: string, option: string) {
	await user.click(screen.getByRole("combobox", { name }));
	await user.click(await screen.findByRole("option", { name: option }));
}

async function fillIn(user: UserEvent) {
	await user.type(
		await screen.findByRole("textbox", { name: "Outcome" }),
		"Constants are folded",
	);
	await user.type(
		await screen.findByRole("textbox", { name: "Why" }),
		"Programs start faster",
	);
	await choose(user, "Roadmap", "Next");
	await user.type(field("What must be true"), "It folds sums");
	await user.type(field("How to check it"), "Run fold_sums");
}

const save = (user: UserEvent) =>
	user.click(screen.getByRole("button", { name: /^Save goal/ }));

describe("the page that writes a goal", () => {
	it("opens the first issue with the same save", async () => {
		const user = userEvent.setup();
		server.use(maps("poggle"));
		const sent = takeGoalsWithIssue(() =>
			HttpResponse.json(makeIssue({ number: 7, goal: 3 }), { status: 201 }),
		);
		const { router } = openApp("/goals/new");
		await fillIn(user);
		await save(user);
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/issues/7"),
		);
		expect(sent).toMatchObject([
			{ product: "poggle", goal: { outcome: "Constants are folded" } },
		]);
	});

	it("saves only the goal when a person wants no issue yet", async () => {
		const user = userEvent.setup();
		server.use(
			maps("poggle", "shop"),
			handleListIssues({ body: { items: [], next: null } }),
		);
		const sent = takeGoals(() =>
			HttpResponse.json(makeGoal({ number: 3 }), { status: 201 }),
		);
		const { router, container } = openApp("/goals/new");
		await fillIn(user);
		await choose(user, "Product", "shop");
		await user.click(screen.getByRole("button", { name: "Add a criterion" }));
		const second = within(screen.getByRole("group", { name: "Criterion 2" }));
		await user.type(
			second.getByRole("textbox", { name: "What must be true" }),
			"It keeps errors",
		);
		await user.type(
			second.getByRole("textbox", { name: "How to check it" }),
			"Read a trace",
		);
		await withoutIssue(user);
		await expectNoAxeViolations(container);
		await save(user);
		expect(
			await screen.findByRole("heading", { name: "Constants are folded" }),
		).toBeVisible();
		expect(router.state.location.pathname).toBe("/goals/3");
		expect(sent).toEqual([
			{
				product: "shop",
				text: {
					outcome: "Constants are folded",
					why: "Programs start faster",
					interface: "",
					horizon: "next",
					criteria: [
						{
							id: "1.1",
							revision: 1,
							text: "It folds sums",
							check: "Run fold_sums",
						},
						{
							id: "1.2",
							revision: 1,
							text: "It keeps errors",
							check: "Read a trace",
						},
					],
				},
			},
		]);
	});

	it("asks at each save when the session is over, and keeps the words", async () => {
		const user = userEvent.setup();
		server.use(maps("poggle"));
		openApp("/goals/new");
		await fillIn(user);
		server.use(
			handleGetSession(() => errorResponse("not_signed_in")),
			handleCreateIssueWithGoal(() => errorResponse("not_signed_in")),
		);
		const saveAndStay = async () => {
			await save(user);
			await user.click(
				await screen.findByRole("button", { name: "Keep editing" }),
			);
			await waitFor(() =>
				expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
			);
		};
		await saveAndStay();
		await saveAndStay();
		expect(field("Outcome")).toHaveValue("Constants are folded");
	});

	it("needs only the keyboard, from the command menu on", async () => {
		const user = userEvent.setup();
		server.use(
			maps("poggle"),
			handleListIssues({ body: { items: [], next: null } }),
		);
		const sent = takeGoalsWithIssue(() =>
			HttpResponse.json(makeIssue({ number: 7 }), { status: 201 }),
		);
		const { router } = openApp("/issues");
		await screen.findByRole("main");
		await openCommandPalette(user);
		await user.keyboard("New goal{Enter}");
		await waitFor(() => expect(field("Outcome")).toHaveFocus());
		await user.keyboard("Constants are folded{Tab}Speed{Tab}");
		// The only product is already chosen.
		await user.keyboard("{Tab}{Enter}");
		await screen.findByRole("option", { name: "Now" });
		await user.keyboard("{ArrowDown}{Enter}");
		await waitFor(() =>
			expect(screen.getByRole("combobox", { name: "Roadmap" })).toHaveFocus(),
		);
		await user.keyboard("{Tab}{Enter}");
		await waitFor(() => expect(field("Interface")).toHaveFocus());
		await user.keyboard("poggle build");
		const back = "{Shift>}{Tab}{/Shift}";
		await user.keyboard(back.repeat(3));
		expect(field("What must be true")).toHaveFocus();
		await user.keyboard("It folds sums{Tab}Run fold_sums");
		await user.keyboard("{Control>}{Enter}{/Control}");
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/issues/7"),
		);
		expect(sent).toHaveLength(1);
		expect(sent[0]?.goal.interface).toBe("poggle build");
		expect(sent[0]?.goal.criteria).toMatchObject([
			{ text: "It folds sums", check: "Run fold_sums" },
		]);
	});

	it("says which fields are missing, and sends nothing", async () => {
		const user = userEvent.setup();
		server.use(maps("poggle", "shop"));
		const sent = takeGoalsWithIssue(() => errorResponse("internal"));
		openApp("/goals/new");
		await screen.findByRole("textbox", { name: "Outcome" });
		await save(user);
		// Outcome, why, and both fields of the criterion.
		expect(await screen.findAllByText("This field is required.")).toHaveLength(
			4,
		);
		for (const chip of ["Product", "Roadmap"]) {
			expect(
				screen.getByText(`${chip}: This field is required.`),
			).toBeVisible();
		}
		expect(field("Outcome")).toBeInvalid();
		expect(sent).toEqual([]);
	});

	it.each([
		[
			"refuses",
			() => errorResponse("not_allowed"),
			"The error not_allowed.",
		] as const,
		[
			"does not answer",
			() => HttpResponse.error(),
			"The server did not answer. It may still have saved this. Check your connection before you try again.",
		] as const,
	])("keeps the words when the server %s", async (_, respond, message) => {
		const user = userEvent.setup();
		server.use(maps("poggle"));
		takeGoalsWithIssue(respond);
		const { router } = openApp("/goals/new");
		await fillIn(user);
		await save(user);
		expect(await screen.findByRole("alert")).toHaveTextContent(message);
		expect(field("Outcome")).toHaveValue("Constants are folded");
		expect(field("How to check it")).toHaveValue("Run fold_sums");
		expect(router.state.location.pathname).toBe("/goals/new");
	});

	it("shows a failure when the browser is offline", async () => {
		const user = userEvent.setup();
		server.use(maps("poggle"));
		takeGoalsWithIssue(() => HttpResponse.error());
		openApp("/goals/new");
		await fillIn(user);
		onlineManager.setOnline(false);
		onTestFinished(() => onlineManager.setOnline(true));
		await save(user);
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"The server did not answer.",
		);
	});

	it("says that more products did not load", async () => {
		const user = userEvent.setup();
		server.use(
			handleListMaps({
				body: {
					items: [{ product: "poggle", saved_at: "2026-12-29T10:00:00Z" }],
					next: "older",
				},
			}),
		);
		openApp("/goals/new");
		const more = await screen.findByRole("button", { name: "Load more" });
		server.use(handleListMaps(() => errorResponse("internal")));
		await user.click(more);
		expect(await screen.findByRole("button", { name: "Retry" })).toBeVisible();
		expect(field("Outcome")).toBeVisible();
	});

	it("asks before a person leaves words that are not saved", async () => {
		const user = userEvent.setup();
		server.use(maps("poggle"));
		const { router } = openApp("/goals/new");
		await fillIn(user);
		await user.click(screen.getByRole("link", { name: "Map" }));
		await user.click(
			await screen.findByRole("button", { name: "Keep editing" }),
		);
		expect(router.state.location.pathname).toBe("/goals/new");
		expect(field("Why")).toHaveTextContent("Programs start faster");
	});
});
