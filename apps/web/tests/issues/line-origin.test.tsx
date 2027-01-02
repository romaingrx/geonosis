import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueCode,
	handleGetIssueCodeOrigins,
	handleGetIssueHistory,
} from "@geonosis/api/msw";
import type { ChangedCode, LineOrigins, Origin } from "@geonosis/logic/issues";
import { errorResponse, makeIssue } from "@geonosis/logic/testing";
import { codeLine, giveElementsSize } from "@geonosis/ui/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupApp } from "../app";
import {
	A,
	AT,
	B,
	BUILD,
	C,
	changedCode,
	file,
	merge,
	part,
	SHOP,
} from "./merge";
import { NO_CHANGE } from "./no-change";

const { server, openApp } = setupApp();

const QUESTION = merge(1, [SHOP]);
const DATE = file("src/date.ts", 1, {
	patch: "@@ -1,4 +1,5 @@\n+const now = 1;\n first\n second\n third\n fourth",
});
const CODE = changedCode(part(SHOP, [DATE]));
const OTHER_RUN = "01a2c1ba-0000-7000-8000-0000000000b2";

const commit = (letter: string, origin: Origin, subject = letter) => ({
	commit: letter.repeat(40),
	subject,
	author: "Ada Lovelace",
	at: AT,
	origin,
});
const landed = (number: number, title: string, builds: number): Origin => ({
	kind: "landed",
	issue: { number, title, goal: 2 },
	build: { run: OTHER_RUN, number: builds },
	approvals: [
		{ person: "ada", at: AT },
		{ person: "bob", at: AT },
	],
});
const ORIGINS: LineOrigins = {
	base: A,
	ranges: [
		{ first: 1, last: 1, commit: "1".repeat(40) },
		{ first: 2, last: 2, commit: "2".repeat(40) },
		{ first: 3, last: 3, commit: "3".repeat(40) },
		{ first: 4, last: 4, commit: "4".repeat(40) },
	],
	commits: [
		commit("1", landed(5, "Parse the date", 3)),
		commit("2", landed(6, "Show the day", 1)),
		commit("3", { kind: "commit" }, "Start\u202E the shop"),
		commit("4", {
			kind: "reverted",
			issue: { number: 4, title: "Drop the day", goal: null },
		}),
	],
};

const asked = vi.fn<(search: string) => LineOrigins>(() => ORIGINS);
const giveOrigins = () =>
	server.use(
		handleGetIssueCodeOrigins(({ request }) =>
			HttpResponse.json(asked(new URL(request.url).search)),
		),
	);
const open = async (text: string, name: string) => {
	await waitFor(() => codeLine(text));
	await userEvent.click(codeLine(text));
	return screen.findByRole("region", { name });
};
const openPage = () => openApp(`/issues/7/code/${QUESTION.id}`);
const giveCode = (body: ChangedCode) =>
	server.use(handleGetIssueCode({ body }));

beforeEach(() => {
	giveElementsSize();
	asked.mockClear();
	giveOrigins();
	giveCode(CODE);
	server.use(
		handleGetIssueChange({ body: { ...NO_CHANGE, decisions: [QUESTION] } }),
		handleGetIssue({ body: makeIssue({ title: "Show the date", goal: 1 }) }),
		handleGetIssueHistory({ body: { items: [], next: null } }),
	);
});

describe("why a line is there", () => {
	it.each([
		[1, "Its build"],
		[2, "Last of 2 builds"],
	])("leads from a new line to this issue, build %i", async (number, build) => {
		giveCode({ ...CODE, build: { ...BUILD, number } });
		const { container } = openPage();
		const answer = within(await open("const now = 1;", "New line 1"));
		expect(
			answer.getByRole("link", { name: "#7 Show the date" }),
		).toHaveAttribute("href", "/issues/7");
		expect(answer.getByRole("link", { name: "Goal #1" })).toHaveAttribute(
			"href",
			"/goals/1",
		);
		expect(answer.getByRole("link", { name: build })).toHaveAttribute(
			"href",
			`/issues/7/runs/${BUILD.run}/code`,
		);
		expect(asked).not.toHaveBeenCalled();
		await expectNoAxeViolations(container);
	});

	it("leads from neighbouring older lines to the issues that wrote them", async () => {
		const { container } = openPage();
		const first = await open("first", "Line 2");
		await within(first).findByRole("link", { name: "#5 Parse the date" });
		expect(first).toHaveTextContent(/Goal #2.*Last of 3 builds.*ada approved/);
		expect(first).toHaveTextContent(/bob approved it/);
		expect(
			within(first).getByRole("link", { name: "Last of 3 builds" }),
		).toHaveAttribute("href", `/issues/5/runs/${OTHER_RUN}/code`);
		await expectNoAxeViolations(container);

		const second = await open("second", "Line 3");
		await within(second).findByRole("link", { name: "#6 Show the day" });
		expect(asked.mock.calls).toEqual([
			[`?decision=${QUESTION.id}&part=1&path=src%2Fdate.ts`],
		]);
	});

	it("shows only the commit when no issue made the line", async () => {
		openPage();
		const answer = await open("third", "Line 4");
		await within(answer).findByText("Start⟨U+202E⟩ the shop");
		expect(answer).toHaveTextContent(/By Ada Lovelace.*Dec 31, 2026/);
		const links = within(answer).getAllByRole("link");
		expect(links.map((link) => link.getAttribute("href"))).toEqual([
			`https://github.com/ada/shop/commit/${"3".repeat(40)}`,
		]);
	});

	it("says that a line came back with a revert", async () => {
		openPage();
		const answer = await open("fourth", "Line 5");
		await within(answer).findByRole("link", { name: "#4 Drop the day" });
		expect(answer).toHaveTextContent(/^Came back when .* was taken out/);
	});

	it("says when GitHub does not answer, and tries again", async () => {
		server.use(
			handleGetIssueCodeOrigins(() => errorResponse("code_host_failed")),
		);
		openPage();
		const answer = await open("first", "Line 2");
		const retry = await within(answer).findByRole("button", { name: "Retry" });
		expect(codeLine("second")).toBeDefined();
		giveOrigins();
		retry.focus();
		await userEvent.keyboard("{Enter}");
		await within(answer).findByRole("link", { name: "#5 Parse the date" });
		expect(answer).toHaveFocus();
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(answer).not.toBeInTheDocument());
		expect(codeLine("first")).toBeDefined();
	});

	it("reads the code again when it landed on a newer main", async () => {
		asked.mockReturnValueOnce({ ...ORIGINS, base: C });
		openPage();
		const answer = await open("first", "Line 2");
		await within(answer).findByText(/^The change landed on newer code/);
		const newer = { ...SHOP, base: C, head: B };
		giveCode(
			changedCode(
				part(newer, [
					file("src/date.ts", 1, { patch: "@@ -1 +1,2 @@\n+newer\n first" }),
				]),
			),
		);
		await userEvent.click(within(answer).getByRole("button"));
		await waitFor(() => codeLine("newer"));
	});
});
