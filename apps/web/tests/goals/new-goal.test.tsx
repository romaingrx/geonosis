import {
	handleCreateGoal,
	handleGetSession,
	handleListIssues,
	handleListMaps,
	handleListVersions,
} from "@geonosis/api/msw";
import type { NewGoal } from "@geonosis/logic/goals";
import { errorResponse, makeGoal } from "@geonosis/logic/testing";
import { openCommandPalette } from "@geonosis/ui/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { onlineManager } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { setupApp } from "../app";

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
	it("saves the words of a person and opens the goal", async () => {
		const user = userEvent.setup();
		server.use(maps("poggle", "shop"));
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
			handleCreateGoal(() => errorResponse("not_signed_in")),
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
		const sent = takeGoals(() =>
			HttpResponse.json(makeGoal(), { status: 201 }),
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
		await user.keyboard("{Tab}{Tab}It folds sums{Tab}Run fold_sums");
		await user.keyboard("{Control>}{Enter}{/Control}");
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/goals/3"),
		);
		expect(sent).toHaveLength(1);
		expect(sent[0]?.text.criteria).toMatchObject([
			{ text: "It folds sums", check: "Run fold_sums" },
		]);
	});

	it("says which fields are missing, and sends nothing", async () => {
		const user = userEvent.setup();
		server.use(maps("poggle", "shop"));
		const sent = takeGoals(() => errorResponse("internal"));
		openApp("/goals/new");
		await screen.findByRole("textbox", { name: "Outcome" });
		await save(user);
		// Product, outcome, why, roadmap, and both fields of the criterion.
		expect(await screen.findAllByText("This field is required.")).toHaveLength(
			6,
		);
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
		takeGoals(respond);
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
		takeGoals(() => HttpResponse.error());
		openApp("/goals/new");
		await fillIn(user);
		onlineManager.setOnline(false);
		onTestFinished(() => onlineManager.setOnline(true));
		await save(user);
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"The server did not answer.",
		);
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
