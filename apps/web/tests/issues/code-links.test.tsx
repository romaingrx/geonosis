import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
} from "@geonosis/api/msw";
import {
	type Decision,
	issueChangeQueryOptions,
	type PartDifference,
} from "@geonosis/logic/issues";
import { makeIssue } from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { setupApp } from "../app";
import { NO_CHANGE } from "./no-change";

const { server, openApp } = setupApp();

const A = "a".repeat(40);
const B = "b".repeat(40);
const C = "c".repeat(40);

const merge = (id: number, code: PartDifference[]): Decision => ({
	id: `01a2c1ba-0000-7000-8000-00000000000${id}`,
	product: "shop",
	subject: { kind: "merge", issue: 7, code },
	version: `version ${id}`,
	question: "Can these commits go to main?",
	input: { kind: "pick", options: ["yes", "no"] },
	state: { kind: "open", asked: "ada" },
});

const SHOP = { repo: "ada/shop", base: A, head: B, title: null };
const DOCS = { repo: "ada/docs", base: B, head: C, title: null };

const show = (decision: Decision) =>
	server.use(
		handleGetIssueChange({ body: { ...NO_CHANGE, decisions: [decision] } }),
	);

const addresses = () =>
	screen
		.queryAllByRole("link", { name: /^Changes in/ })
		.map((link) => link.getAttribute("href"));

async function openQuestion(decision: Decision) {
	show(decision);
	const app = openApp("/issues/7");
	await screen.findByRole("form", { name: decision.question });
	return app;
}

beforeEach(() => {
	server.use(
		handleGetIssue({ body: makeIssue({ title: "Show the date" }) }),
		handleGetIssueHistory({ body: { items: [], next: null } }),
	);
});

describe("the links to the code of a merge", () => {
	it("opens the difference of each repo in a new tab", async () => {
		const { container } = await openQuestion(merge(1, [SHOP, DOCS]));
		expect(addresses()).toEqual([
			`https://github.com/ada/shop/compare/${A}...${B}`,
			`https://github.com/ada/docs/compare/${B}...${C}`,
		]);
		expect(
			screen.getByRole("link", {
				name: "Changes in ada/shop (opens a new tab)",
			}),
		).toHaveAttribute("target", "_blank");
		await expectNoAxeViolations(container);
	});

	it("lists the parts in the order in which they land", async () => {
		const { container } = await openQuestion(
			merge(1, [
				{ ...SHOP, title: "Parse the date" },
				DOCS,
				{ ...SHOP, base: B, head: C, title: "Show the date" },
			]),
		);
		const names = screen
			.getAllByRole("link", { name: /opens a new tab/ })
			.map((link) => link.closest("li")?.textContent);
		expect(names).toEqual([
			"ada/shop: Parse the date (opens a new tab)",
			"Changes in ada/docs (opens a new tab)",
			"ada/shop: Show the date (opens a new tab)",
		]);
		await expectNoAxeViolations(container);
	});

	it("comes before the answers with the keyboard", async () => {
		await openQuestion(merge(1, [SHOP]));
		screen.getByRole("link", { name: /ada\/shop/ }).focus();
		await userEvent.tab();
		expect(screen.getByRole("button", { name: "Yes" })).toHaveFocus();
	});

	it("shows only the newest code beside a new question", async () => {
		const { router, queryClient } = await openQuestion(merge(1, [SHOP]));
		show(merge(2, [{ ...SHOP, head: C }]));
		await queryClient.invalidateQueries(
			issueChangeQueryOptions(router.options.context.client, 7),
		);
		await waitFor(() =>
			expect(addresses()).toEqual([
				`https://github.com/ada/shop/compare/${A}...${C}`,
			]),
		);
	});

	it.each([{ kind: "shown", text: "Good" } as const, null])(
		"stays after the answer, also when the issue is closed: %o",
		async (reason) => {
			const decision = merge(1, [SHOP]);
			const at = "2026-12-31T10:00:00Z";
			show({
				...decision,
				state: {
					kind: "answered",
					asked: "ada",
					answer: {
						option: "yes",
						reason,
						by: { kind: "person", login: "ada" },
						at,
					},
				},
			});
			server.use(
				handleGetIssue({ body: makeIssue({ state: "closed" }) }),
				handleGetIssueHistory({
					body: {
						items: [
							{
								id: "01a2c1ba-0000-7000-8000-000000000009",
								at,
								by: { kind: "person", name: "ada" },
								change: {
									kind: "answered",
									decision: decision.id,
									topic: "merge",
									question: decision.question,
									option: "yes",
									reason,
								},
							},
						],
						next: null,
					},
				}),
			);
			openApp("/issues/7");
			const activity = await screen.findByRole("list", { name: "Activity" });
			expect(activity).toHaveTextContent("ada approved the merge");
			await waitFor(() => expect(addresses()).toHaveLength(1));
		},
	);

	it("leaves a question about something else alone", async () => {
		await openQuestion({ ...merge(1, []), subject: { kind: "goal", goal: 3 } });
		expect(addresses()).toEqual([]);
	});
});
