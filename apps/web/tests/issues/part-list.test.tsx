import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueCode,
	handleGetIssueHistory,
} from "@geonosis/api/msw";
import { type Decision, issueChangeQueryOptions } from "@geonosis/logic/issues";
import { errorResponse, makeIssue } from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupApp } from "../app";
import {
	AT,
	answered,
	B,
	C,
	DOCS,
	file,
	merge,
	part,
	SHOP,
	changedCode,
} from "./merge";
import { NO_CHANGE } from "./no-change";

const { server, openApp } = setupApp();

const show = (...decisions: Decision[]) =>
	server.use(handleGetIssueChange({ body: { ...NO_CHANGE, decisions } }));

const links = () => screen.queryAllByRole("link", { name: /ada\// });
const addresses = () => links().map((link) => link.getAttribute("href"));
const codeOf = ({ id }: Decision, number: number) =>
	`/issues/7/code/${id}?part=${number}`;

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
		handleGetIssueCode({
			body: changedCode(
				part(SHOP, [file("a.ts", 2), file("b.ts", 3, { removed: 1 })]),
				part(DOCS, [file("c.md", 4)], false),
			),
		}),
	);
});

describe("the parts of a merge question", () => {
	it("open their code here, with the size of each", async () => {
		const { container } = await openQuestion(
			merge(1, [{ ...SHOP, title: "Parse the date" }, DOCS]),
		);
		await screen.findByText("2 files");
		expect(links().map((link) => link.textContent)).toEqual([
			"ada/shop: Parse the date 2 files +5−1",
			"Changes in ada/docs At least 1 file +4",
		]);
		expect(addresses()).toEqual([
			codeOf(merge(1, []), 1),
			codeOf(merge(1, []), 2),
		]);
		await expectNoAxeViolations(container);
	});

	it("still open without an answer of GitHub", async () => {
		const ask = vi.fn(() => errorResponse("code_host_failed"));
		server.use(handleGetIssueCode(ask));
		await openQuestion(merge(1, [SHOP]));
		await waitFor(() => expect(ask).toHaveBeenCalled());
		expect(links().map((link) => link.textContent)).toEqual([
			"Changes in ada/shop ",
		]);
		expect(screen.getByRole("button", { name: "Yes" })).toBeEnabled();
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("come before the answers with the keyboard", async () => {
		await openQuestion(merge(1, [SHOP]));
		screen.getByRole("link", { name: /ada\/shop/ }).focus();
		await userEvent.tab();
		expect(screen.getByRole("button", { name: "Yes" })).toHaveFocus();
	});

	it("are only those of the newest question", async () => {
		const { router, queryClient } = await openQuestion(merge(1, [SHOP]));
		const next = merge(2, [{ ...SHOP, head: C }]);
		show(next);
		await queryClient.invalidateQueries(
			issueChangeQueryOptions(router.options.context.client, 7),
		);
		await waitFor(() => expect(addresses()).toEqual([codeOf(next, 1)]));
	});

	it.each([{ kind: "shown", text: "Good" } as const, null])(
		"stay after each answer, and ask GitHub for nothing: %o",
		async (reason) => {
			const ask = vi.fn(() => errorResponse("code_host_failed"));
			const decisions = [
				merge(1, [SHOP]),
				merge(2, [{ ...SHOP, base: B, head: C }]),
			];
			show(...decisions.map((decision) => answered(decision, reason)));
			server.use(
				handleGetIssueCode(ask),
				handleGetIssue({ body: makeIssue({ state: "closed" }) }),
				handleGetIssueHistory({
					body: {
						items: decisions.map(({ id, question }, index) => ({
							id: `01a2c1ba-0000-7000-8000-00000000009${index}`,
							at: AT,
							by: { kind: "person", name: "ada" },
							change: {
								kind: "answered",
								decision: id,
								topic: "merge",
								question,
								option: "yes",
								reason,
							},
						})),
						next: null,
					},
				}),
			);
			openApp("/issues/7");
			const activity = await screen.findByRole("list", { name: "Activity" });
			expect(activity).toHaveTextContent("ada approved the merge");
			await waitFor(() =>
				expect(addresses()).toEqual(
					decisions.map((decision) => codeOf(decision, 1)),
				),
			);
			expect(ask).not.toHaveBeenCalled();
		},
	);

	it("are missing from a question about something else", async () => {
		await openQuestion({ ...merge(1, []), subject: { kind: "goal", goal: 3 } });
		expect(addresses()).toEqual([]);
	});
});
