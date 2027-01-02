import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
	handleGetMap,
	handleResolveComment,
	handleWriteComment,
} from "@geonosis/api/msw";
import type { ChangeDetails, Decision, Run } from "@geonosis/logic/issues";
import { errorResponse, makeComment, makeIssue } from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { setupApp } from "../app";
import { marker, openThread } from "../comments/open-thread";
import { select } from "../comments/select-words";
import { NO_CHANGE } from "./no-change";

const { server, openApp, tell } = setupApp();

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
	setup: null,
	conversation: { state: "missing" },
	summary: null,
	created_at: AT,
};

const ASKED: Decision = {
	id: "01a2c1ba-0000-7000-8000-000000000001",
	product: "shop",
	subject: { kind: "question", issue: 7, asker: { kind: "run", run: RUN.id } },
	version: "first",
	question: "Which date do we show?",
	input: { kind: "write", suggestions: ["Ours", "Theirs"] },
	state: { kind: "open", asked: "ada" },
};

const OTHER: Decision = {
	...ASKED,
	id: "01a2c1ba-0000-7000-8000-000000000002",
	question: "Also for late orders?",
};

const ANSWERED: Decision = {
	...ASKED,
	state: {
		kind: "answered",
		asked: "ada",
		answer: {
			option: "Ours",
			reason: null,
			by: { kind: "person", login: "ada" },
			at: AT,
		},
	},
};

const COMMENT = makeComment({
	id: "01a2c1ba-0000-7000-8000-200000000001",
	about: {
		kind: "passage",
		source: { kind: "question", decision: ASKED.id },
		quote: { exact: "date", prefix: "Which ", suffix: " do we show?" },
	},
	words: "date",
	text: "The promised one?",
	by: "ada",
});

const show = (change: Partial<ChangeDetails>) =>
	server.use(
		handleGetIssueChange({ body: { ...NO_CHANGE, runs: [RUN], ...change } }),
	);

/** The question where a person can select its words, once its Markdown loaded. */
const question = async (text = ASKED.question) =>
	screen.findByText(text, { selector: "[data-slot=markdown-view] p" });

const title = (text = ASKED.question) =>
	screen.getByRole("button", { name: new RegExp(text.replace("?", "\\?")) });

const answer = () => screen.getByRole("textbox", { name: "Your answer" });

beforeEach(() => {
	// jsdom has no layout.
	Range.prototype.getBoundingClientRect = () => new DOMRect();
	server.use(
		handleGetIssue({ body: makeIssue() }),
		handleGetIssueHistory({ body: { items: [], next: null } }),
		handleGetMap(() => errorResponse("map_not_found")),
	);
});

describe("a comment on words of a question", () => {
	it.each([
		["a press", () => userEvent.click(screen.getByText("Comment"))],
		[
			"the keyboard",
			() => userEvent.keyboard("{Control>}{Alt>}m{/Alt}{/Control}"),
		],
	])("starts with %s, and answers nothing", async (_, start) => {
		const sent: unknown[] = [];
		server.use(
			handleWriteComment(async ({ request }) => {
				sent.push(await request.json());
				show({ decisions: [ASKED, OTHER], comments: [COMMENT] });
				return HttpResponse.json(COMMENT, { status: 201 });
			}),
		);
		show({ decisions: [ASKED, OTHER] });
		const { container } = openApp("/issues/7");
		const words = await question();
		await userEvent.type(answer(), "Ours, I think");

		select(words, 6, 10);
		await start();
		const dialog = within(await screen.findByRole("dialog"));
		await waitFor(async () =>
			expect(await dialog.findByRole("textbox")).toHaveFocus(),
		);
		await userEvent.keyboard("The promised one?{Control>}{Enter}{/Control}");

		expect(await marker("date")).toBeVisible();
		expect(sent).toEqual([{ about: COMMENT.about, text: "The promised one?" }]);
		expect(screen.getByText("date", { selector: "mark" })).toBeVisible();
		expect(answer()).toHaveValue("Ours, I think");
		await expectNoAxeViolations(container);
	});

	it("stays with its question, which still folds and unfolds", async () => {
		show({ decisions: [ASKED, OTHER], comments: [COMMENT] });
		openApp("/issues/7");
		await marker("date");

		await userEvent.click(title(OTHER.question));
		expect(await question(OTHER.question)).toBeVisible();
		expect(screen.queryByText("date", { selector: "mark" })).toBeNull();
		await userEvent.click(title());
		expect(title()).toHaveAttribute("aria-expanded", "true");
		const thread = await openThread("date");
		expect(thread.getByText("The promised one?")).toBeVisible();
		await userEvent.keyboard("{Escape}");
		await userEvent.click(title());
		expect(title()).toHaveAttribute("aria-expanded", "false");
	});

	it("stays with its words after the answer, until a person resolves it", async () => {
		const resolved: unknown[] = [];
		server.use(
			handleResolveComment(({ params }) => {
				resolved.push(params.id);
				show({ decisions: [ANSWERED] });
				return new HttpResponse(null, { status: 204 });
			}),
		);
		show({ decisions: [ANSWERED], comments: [COMMENT] });
		openApp("/issues/7");
		const list = await screen.findByRole("list", {
			name: "Comments on what runs said",
		});
		expect(within(list).getByText("date")).toBeVisible();
		expect(within(list).getByText("The promised one?")).toBeVisible();
		await userEvent.click(
			within(list).getByRole("button", { name: /^Resolve/ }),
		);
		await waitFor(() => expect(list).not.toBeInTheDocument());
		expect(resolved).toEqual([COMMENT.id]);
	});

	it("is not lost when somebody else answers first", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		onTestFinished(() => void vi.useRealTimers());
		show({ decisions: [ASKED] });
		openApp("/issues/7");
		select(await question(), 6, 10);
		await userEvent.click(screen.getByText("Comment"));
		const dialog = within(await screen.findByRole("dialog"));
		await userEvent.type(await dialog.findByRole("textbox"), "Promised?");
		show({ decisions: [ANSWERED] });
		await tell();
		const list = await screen.findByRole("list", {
			name: "Comments on what runs said",
		});
		expect(await within(list).findByRole("textbox")).toHaveTextContent(
			"Promised?",
		);
	});

	it("is a draft of its question while it is unsent", async () => {
		show({ decisions: [ASKED, OTHER] });
		openApp("/issues/7");
		select(await question(), 6, 10);
		await userEvent.click(screen.getByText("Comment"));
		const dialog = within(await screen.findByRole("dialog"));
		await userEvent.type(await dialog.findByRole("textbox"), "Promised?");
		await userEvent.keyboard("{Escape}");
		await userEvent.click(title(OTHER.question));
		expect(title()).toHaveTextContent("Draft");
		expect(title(OTHER.question)).not.toHaveTextContent("Draft");
		await userEvent.click(title());
		const words = await screen.findByText("date", { selector: "mark" });
		await userEvent.click(words);
		expect(
			await screen.findByRole("textbox", { name: /omment/ }),
		).toHaveTextContent("Promised?");
	});

	it("leaves the headings of the question under its title", async () => {
		show({ decisions: [{ ...ASKED, question: "# Dates\n\nOurs?" }] });
		openApp("/issues/7");
		expect(
			await screen.findByRole("heading", { name: "Dates", level: 3 }),
		).toBeVisible();
	});

	it("has no place in a question of core", async () => {
		show({
			decisions: [
				{
					...ASKED,
					subject: {
						kind: "question",
						issue: 7,
						asker: { kind: "core", run: RUN.id },
					},
				},
			],
		});
		openApp("/issues/7");
		select(await screen.findByText(ASKED.question), 6, 10);
		expect(screen.queryByText("Comment")).toBeNull();
	});
});
