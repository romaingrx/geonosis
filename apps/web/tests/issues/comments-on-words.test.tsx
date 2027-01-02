import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
	handleGetMap,
	handleReplyToComment,
	handleResolveComment,
	handleWriteComment,
} from "@geonosis/api/msw";
import type { ChangeDetails, IssueEvent, Run } from "@geonosis/logic/issues";
import { errorResponse, makeComment, makeIssue } from "@geonosis/logic/testing";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { setupApp } from "../app";
import { NO_CHANGE } from "./no-change";

const { server, openApp } = setupApp();

const AT = "2026-12-29T10:00:00Z";

const RUN: Run = {
	id: "01a2c1ba-0000-7000-8000-000000000003",
	product: "shop",
	issue: { number: 7, attempt: 1 },
	job: "plan",
	place: { kind: "pod" },
	status: "passed",
	agent: null,
	model_answered: null,
	cost_micro_usd: null,
	description: null,
	conversation: { state: "missing" },
	summary: {
		kind: "shown",
		can_be_quoted: true,
		text: "The date comes from checkout.",
	},
	created_at: AT,
};

const COMMENT = makeComment({
	id: "01a2c1ba-0000-7000-8000-200000000001",
	about: {
		kind: "passage",
		source: { kind: "run", run: RUN.id },
		quote: { exact: "date", prefix: "The ", suffix: " comes from checkout." },
	},
	words: "date",
	text: "Ours or theirs?",
	by: "ada",
});

const ENDED: IssueEvent = {
	id: RUN.id,
	at: AT,
	by: { kind: "app", name: "Geonosis", person: null },
	change: {
		kind: "run_ended",
		run: RUN.id,
		job: "plan",
		outcome: "passed",
		cause: null,
	},
};

const show = (change: Partial<ChangeDetails>) =>
	server.use(handleGetIssueChange({ body: { ...NO_CHANGE, ...change } }));

async function openRun(run: Run, text: string) {
	show({ runs: [run] });
	openApp("/issues/7");
	await userEvent.click(await screen.findByRole("button", { name: /Plan/ }));
	return screen.findByText(text);
}

function select(element: HTMLElement, start: number, end: number) {
	const text = element.firstChild;
	if (!text) throw new Error("it has no text");
	act(() => {
		document.getSelection()?.setBaseAndExtent(text, start, text, end);
		document.dispatchEvent(new Event("selectionchange"));
	});
}

beforeEach(() => {
	// jsdom has no layout.
	Range.prototype.getBoundingClientRect = () => new DOMRect();
	server.use(
		handleGetIssue({ body: makeIssue() }),
		handleGetIssueHistory({ body: { items: [ENDED], next: null } }),
		handleGetMap(() => errorResponse("map_not_found")),
	);
});

describe("a comment on words that a run said", () => {
	it("holds the selected words, and stands under them", async () => {
		const sent: unknown[] = [];
		server.use(
			handleWriteComment(async ({ request }) => {
				sent.push(await request.json());
				show({ runs: [RUN], comments: [COMMENT] });
				return HttpResponse.json(COMMENT, { status: 201 });
			}),
		);

		select(await openRun(RUN, "The date comes from checkout."), 4, 8);
		await userEvent.click(screen.getByRole("button", { name: "Comment" }));
		const form = within(screen.getByRole("form"));
		await waitFor(async () =>
			expect(await form.findByRole("textbox")).toHaveFocus(),
		);
		await userEvent.keyboard("Ours or theirs?{Control>}{Enter}{/Control}");

		expect(await screen.findAllByText("Ours or theirs?")).toHaveLength(2);
		expect(sent).toEqual([{ about: COMMENT.about, text: "Ours or theirs?" }]);
		expect(screen.queryByRole("form")).toBeNull();
		expect(screen.getByText("date", { selector: "mark" })).toBeVisible();
	});

	it("keeps what a person writes when they select words above it", async () => {
		const summary = {
			kind: "shown",
			can_be_quoted: true,
			text: "One two",
		} as const;
		const text = await openRun({ ...RUN, summary }, "One two");
		const start = async (from: number, to: number) => {
			select(text, from, to);
			await userEvent.click(screen.getByRole("button", { name: "Comment" }));
		};
		await start(4, 7);
		await waitFor(async () =>
			expect(await screen.findByRole("textbox")).toHaveFocus(),
		);
		await userEvent.keyboard("Why?");
		const word = screen.getByText("two", { selector: "mark" });
		select(word, 0, 3);
		await userEvent.click(
			screen.getAllByRole("button", { name: "Comment" }).at(-1) ?? word,
		);
		expect(screen.getByRole("textbox")).toHaveTextContent("Why?");
		select(text, 0, 3);
		await userEvent.click(
			screen.getAllByRole("button", { name: "Comment" }).at(-1) ?? word,
		);
		await waitFor(() => expect(screen.getAllByRole("textbox")).toHaveLength(2));
		const first = screen
			.getAllByRole("textbox")
			.find((one) => one.textContent === "Why?");
		expect(first).toBeVisible();
		expect(first).not.toHaveFocus();
	});

	it("has its place also when the activity does not load", async () => {
		server.use(handleGetIssueHistory(() => errorResponse("internal")));
		show({ runs: [RUN], comments: [COMMENT] });
		openApp("/issues/7");
		const list = await screen.findByRole("list", {
			name: "Comments on what runs said",
		});
		expect(list).toHaveTextContent(/^date.*ada.*Ours or theirs\?/);
	});

	it("leaves its words without a mark when it is resolved, until a person asks", async () => {
		const resolved = { by: "ada", at: AT };
		show({ runs: [RUN], comments: [{ ...COMMENT, resolved }] });
		openApp("/issues/7");
		await userEvent.click(await screen.findByRole("button", { name: /Plan/ }));
		await screen.findByText("The date comes from checkout.");
		expect(screen.queryByText("date", { selector: "mark" })).toBeNull();
		const [section, run] = screen.getAllByRole("button", {
			name: "Show 1 resolved comment",
		});
		if (!section || !run) throw new Error("a place has no button");
		await userEvent.click(run);
		expect(screen.getByText("date", { selector: "mark" })).toBeVisible();
		expect(screen.getAllByText("Ours or theirs?")).toHaveLength(1);
		await userEvent.click(section);
		expect(screen.getAllByText("Ours or theirs?")).toHaveLength(2);
	});

	it("quotes only the words of the run, next to a resolved comment", async () => {
		const sent: unknown[] = [];
		const resolved = { by: "ada", at: AT };
		server.use(
			handleWriteComment(async ({ request }) => {
				sent.push(await request.json());
				return HttpResponse.json(COMMENT, { status: 201 });
			}),
		);
		show({ runs: [RUN], comments: [{ ...COMMENT, resolved }] });
		openApp("/issues/7");
		await userEvent.click(await screen.findByRole("button", { name: /Plan/ }));
		select(await screen.findByText("The date comes from checkout."), 20, 29);
		await userEvent.click(screen.getByRole("button", { name: "Comment" }));
		await userEvent.type(await screen.findByRole("textbox"), "Why?");
		await userEvent.keyboard("{Control>}{Enter}{/Control}");
		await waitFor(() =>
			expect(sent).toEqual([
				{
					about: {
						...COMMENT.about,
						quote: {
							exact: "checkout.",
							prefix: "The date comes from ",
							suffix: "",
						},
					},
					text: "Why?",
				},
			]),
		);
	});

	it("has one box for a reply, which moves with its words", async () => {
		show({ runs: [RUN], comments: [COMMENT] });
		openApp("/issues/7");
		await userEvent.click(
			await screen.findByRole("button", { name: /^Reply to/ }),
		);
		await userEvent.type(await screen.findByRole("textbox"), "Ours");
		await userEvent.click(screen.getByRole("button", { name: /Plan/ }));
		await userEvent.click(
			await screen.findByRole("button", { name: /^Continue your reply to/ }),
		);
		await waitFor(() =>
			expect(screen.getByRole("textbox")).toHaveTextContent("Ours"),
		);
		expect(
			screen.getAllByRole("button", { name: /^Continue your reply to/ }),
		).toHaveLength(1);
	});

	it("sends a reply once, also from two places", async () => {
		show({ runs: [RUN], comments: [COMMENT] });
		const sending = new EventTarget();
		server.use(
			handleReplyToComment(async () => {
				await new Promise((resolve) => {
					sending.addEventListener("refuse", resolve);
				});
				return HttpResponse.error();
			}),
		);
		openApp("/issues/7");
		await userEvent.click(
			await screen.findByRole("button", { name: /^Reply to/ }),
		);
		await userEvent.type(await screen.findByRole("textbox"), "Ours");
		await userEvent.click(screen.getByRole("button", { name: /Plan/ }));
		const elsewhere = { name: /^Continue your reply to/ };
		await userEvent.click(await screen.findByRole("button", elsewhere));
		const send = { name: /^Reply(?! to| and)/ };
		await userEvent.click(await screen.findByRole("button", send));
		expect(screen.getByRole("button", elsewhere)).toBeDisabled();
		await userEvent.click(screen.getByRole("button", { name: /Plan/ }));
		await userEvent.click(screen.getByRole("button", { name: /Plan/ }));
		expect(await screen.findByRole("button", send)).toHaveAttribute(
			"aria-disabled",
			"true",
		);
		sending.dispatchEvent(new Event("refuse"));
		await waitFor(() =>
			expect(screen.getByRole("button", send)).not.toHaveAttribute(
				"aria-disabled",
				"true",
			),
		);
		expect(screen.getByRole("button", elsewhere)).toBeEnabled();
	});

	it("keeps the box of a reply when the comment is resolved meanwhile", async () => {
		show({ runs: [RUN], comments: [COMMENT] });
		const { queryClient } = openApp("/issues/7");
		await userEvent.click(
			await screen.findByRole("button", { name: /^Reply to/ }),
		);
		await userEvent.type(await screen.findByRole("textbox"), "Ours");
		const resolved = { by: "bob", at: AT };
		show({ runs: [RUN], comments: [{ ...COMMENT, resolved }] });
		await queryClient.invalidateQueries();
		expect(await screen.findByText(/resolved this/)).toBeVisible();
		expect(screen.getByRole("textbox")).toHaveTextContent("Ours");
	});

	it("gives the focus to its section when it is resolved there", async () => {
		show({ comments: [COMMENT] });
		openApp("/issues/7");
		const resolve = await screen.findByRole("button", { name: /^Resolve/ });
		server.use(
			handleResolveComment(() => {
				show({ comments: [{ ...COMMENT, resolved: { by: "ada", at: AT } }] });
				return new HttpResponse(null, { status: 204 });
			}),
		);
		resolve.focus();
		await userEvent.keyboard("{Enter}");
		await screen.findByRole("button", { name: "Show 1 resolved comment" });
		expect(document.body).not.toHaveFocus();
		await userEvent.tab();
		expect(
			screen.getByRole("button", { name: "Show 1 resolved comment" }),
		).toHaveFocus();
	});

	it("is not offered where the server would refuse it", async () => {
		const text = "It tells about the checks.";
		const summary = { kind: "shown", can_be_quoted: false, text } as const;
		select(await openRun({ ...RUN, summary }, text), 0, 7);
		expect(screen.queryByRole("button", { name: "Comment" })).toBeNull();
	});
});
