import {
	handleAnswerDecision,
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
} from "@geonosis/api/msw";
import type { Goal } from "@geonosis/logic/goals";
import {
	type ChangeDetails,
	type Decision,
	issueChangeQueryOptions,
	type Run,
} from "@geonosis/logic/issues";
import {
	errorResponse,
	makeCover,
	makeGoal,
	makeIssue,
} from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { setupApp } from "../app";
import { findFacts } from "./facts";
import { NO_CHANGE } from "./no-change";

const { server, openApp, tell } = setupApp();

const MERGE: Decision = {
	id: "01a2c1ba-0000-7000-8000-000000000001",
	product: "poggle",
	subject: { kind: "merge", issue: 7, code: [] },
	version: "the first commit",
	question: "Do you want to merge this?",
	input: { kind: "pick", options: ["yes", "no"] },
	state: { kind: "open", asked: "ada" },
};

const GOAL: Decision = {
	...MERGE,
	id: "01a2c1ba-0000-7000-8000-000000000002",
	subject: { kind: "goal", goal: 3 },
	version: "the goal",
	question: "Do you want this goal?",
};

const RUN: Run = {
	id: "01a2c1ba-0000-7000-8000-000000000003",
	product: "poggle",
	issue: { number: 7, attempt: 1 },
	job: "write_checks",
	place: { kind: "pod" },
	status: "broken",
	agent: null,
	conversation: null,
	model_answered: null,
	cost_micro_usd: null,
	description: null,
	setup: null,
	summary: null,
	created_at: "2026-12-31T10:00:00Z",
};

const answered = (decision: Decision, reason: string | null): Decision => ({
	...decision,
	state: {
		kind: "answered",
		asked: "ada",
		answer: {
			option: "yes",
			reason: reason === null ? null : { kind: "shown", text: reason },
			by: { kind: "person", login: "bob" },
			at: "2026-12-31T10:00:00Z",
		},
	},
});

const show = (change: Partial<ChangeDetails>) =>
	server.use(handleGetIssueChange({ body: { ...NO_CHANGE, ...change } }));

async function openQuestion(decision: Decision, goal = false) {
	show({ decisions: [decision], goal: goal ? makeGoal() : null });
	const app = openApp("/issues/7");
	await screen.findByRole("form", { name: decision.question });
	return app;
}

const ownAnswer = () => screen.getByRole("textbox", { name: "Your answer" });

const reason = () => screen.getByRole("textbox", { name: "Reason" });

async function writeReason(
	words: string,
	{ form = within(screen.getByRole("form")), user = userEvent.setup() } = {},
) {
	const add = form.queryByRole("button", { name: "Add a reason" });
	if (add) await user.click(add);
	await user.type(form.getByRole("textbox", { name: "Reason" }), words);
}

const option = (name: string) => screen.getByRole("button", { name });

const findForm = async (name: string) =>
	within(await screen.findByRole("form", { name }));

function record(respond: () => Response) {
	const sent: unknown[] = [];
	server.use(
		handleAnswerDecision(async ({ request, params }) => {
			sent.push({ id: params.id, ...(await request.json()) });
			return respond();
		}),
	);
	return sent;
}

beforeEach(() => {
	server.use(
		handleGetIssue({ body: makeIssue({ goal: 3 }) }),
		handleGetIssueHistory({ body: { items: [], next: null } }),
	);
});

function startFakeClock() {
	vi.useFakeTimers({ shouldAdvanceTime: true });
	onTestFinished(() => void vi.useRealTimers());
}

describe("an answer on the page of an issue", () => {
	it("goes out with the version that was read, by keyboard alone", async () => {
		const sent = record(() => {
			show({ decisions: [answered(MERGE, "It works")] });
			return new HttpResponse(null, { status: 204 });
		});
		const { container } = await openQuestion(MERGE);
		await expectNoAxeViolations(container);
		const user = userEvent.setup();
		option("Add a reason").focus();
		await user.keyboard("{Enter}");
		expect(reason()).toHaveFocus();
		await user.keyboard("It works");
		await user.tab();
		expect(option("Yes")).toHaveFocus();
		await user.keyboard("{Enter}");
		await waitFor(() => expect(screen.queryByRole("form")).toBeNull());
		expect(sent).toEqual([
			{
				id: MERGE.id,
				version: "the first commit",
				option: "yes",
				reason: "It works",
			},
		]);
		expect(screen.queryByText(/You wrote/)).toBeNull();
	});

	it("is one of the options of the question", async () => {
		await openQuestion({
			...MERGE,
			subject: {
				kind: "question",
				issue: 7,
				asker: { kind: "core", run: null },
			},
			input: { kind: "pick", options: ["Try again", "Stop"] },
		});
		const buttons = within(screen.getByRole("form")).getAllByRole("button");
		expect(buttons.map((button) => button.textContent)).toEqual([
			"Try again",
			"Stop",
		]);
	});

	it.each([
		[
			{ kind: "shown", can_be_quoted: true, text: "No credit is left" },
			"No credit is left",
		],
		[{ kind: "hidden" }, "Hidden until this issue is closed."],
	] as const)(
		"about a run comes with what it said: %o",
		async (summary, words) => {
			show({
				decisions: [
					{
						...MERGE,
						subject: {
							kind: "question",
							issue: 7,
							asker: { kind: "core", run: RUN.id },
						},
					},
				],
				runs: [
					{
						...RUN,
						id: GOAL.id,
						summary: { kind: "shown", can_be_quoted: true, text: "Earlier" },
					},
					{ ...RUN, summary },
				],
			});
			const { container } = openApp("/issues/7");
			expect(await screen.findByText(words)).toBeVisible();
			expect(screen.queryByText("Earlier")).toBeNull();
			expect(screen.getByText("said")).toHaveTextContent("Write checks said");
			await expectNoAxeViolations(container);
		},
	);

	it.each(["", "  "])("needs no reason when it is a yes: %o", async (typed) => {
		const sent = record(() => {
			show({ decisions: [answered(MERGE, null)] });
			return new HttpResponse(null, { status: 204 });
		});
		await openQuestion(MERGE);
		if (typed) await writeReason(typed);
		await userEvent.click(option("Yes"));
		await waitFor(() => expect(screen.queryByRole("form")).toBeNull());
		expect(sent).toEqual([
			expect.objectContaining({ option: "yes", reason: null }),
		]);
	});

	it.each([
		[MERGE, "No"],
		[
			{
				...MERGE,
				subject: {
					kind: "question",
					issue: 7,
					asker: { kind: "core", run: null },
				},
				input: { kind: "pick", options: ["yes", "Stop"] },
			} satisfies Decision,
			"Yes",
		],
	])("asks for the reason of anything else", async (decision, name) => {
		const sent = record(() => new HttpResponse(null, { status: 204 }));
		await openQuestion(decision);
		await userEvent.click(option(name));
		expect(await screen.findByText("This field is required.")).toBeVisible();
		expect(reason()).toHaveFocus();
		expect(sent).toEqual([]);
		await writeReason("Too slow");
		await userEvent.click(option(name));
		await waitFor(() =>
			expect(sent).toEqual([expect.objectContaining({ reason: "Too slow" })]),
		);
	});

	it("keeps the reason when somebody else was first", async () => {
		record(() => {
			show({ decisions: [answered(MERGE, "Bob likes it")] });
			return errorResponse("outdated");
		});
		await openQuestion(MERGE);
		await writeReason("Not like this");
		await userEvent.click(option("No"));
		await waitFor(() => expect(screen.queryByRole("form")).toBeNull());
		expect(screen.getByRole("status")).toHaveTextContent(
			/was answered or changed meanwhile.*You wrote:.*Not like this/,
		);
		await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
		expect(screen.queryByText(/You wrote/)).toBeNull();
	});

	it("keeps the reason when it does not arrive", async () => {
		record(() => HttpResponse.error());
		await openQuestion(MERGE);
		await writeReason("It works");
		await userEvent.click(option("Yes"));
		expect(
			await screen.findByText(/It may still have saved this/),
		).toBeVisible();
		expect(reason()).toHaveValue("It works");
		expect(option("Yes")).toBeEnabled();
	});

	it("that did not arrive is still marked after another one", async () => {
		const other = { ...GOAL, question: "Do you want this map?" };
		show({ decisions: [MERGE, other] });
		openApp("/issues/7");
		const first = await findForm(MERGE.question);
		record(() => HttpResponse.error());
		await writeReason("It works", { form: first });
		await userEvent.click(first.getByRole("button", { name: "Yes" }));
		await first.findByText(/It may still have saved this/);
		record(() => new HttpResponse(null, { status: 204 }));
		await userEvent.click(option(`${other.question} Waits for ada`));
		expect(option(`${MERGE.question} Draft`)).toBeVisible();
		const second = await findForm(other.question);
		await writeReason("Good", { form: second });
		await userEvent.click(second.getByRole("button", { name: "Yes" }));
		await waitFor(() =>
			expect(second.getByRole("button", { name: "Yes" })).toHaveAttribute(
				"aria-disabled",
				"true",
			),
		);
		expect(second.getByRole("textbox")).toHaveAttribute("readonly");
		await userEvent.click(option(`${MERGE.question} Draft`));
		expect(first.getByText(/It may still have saved this/)).toBeVisible();
	});

	it("says when a yes without a reason came too late", async () => {
		record(() => {
			show({ decisions: [{ ...MERGE, id: GOAL.id }] });
			return errorResponse("outdated");
		});
		await openQuestion(MERGE);
		await userEvent.click(option("Yes"));
		await waitFor(() =>
			expect(screen.getByRole("status")).toHaveTextContent(
				/was answered or changed meanwhile/,
			),
		);
		expect(screen.queryByText(/You wrote/)).toBeNull();
	});

	it("drops the error of a no when it becomes a yes", async () => {
		record(() => HttpResponse.error());
		await openQuestion(MERGE);
		await userEvent.click(option("No"));
		await screen.findByText("This field is required.");
		await userEvent.click(option("Yes"));
		await screen.findByText(/It may still have saved this/);
		expect(screen.queryByText("This field is required.")).toBeNull();
	});

	it("warns before a no to a goal stops the issue", async () => {
		const sent = record(() => new HttpResponse(null, { status: 204 }));
		await openQuestion(GOAL, true);
		await writeReason("Not now");
		await userEvent.click(option("No"));
		const dialog = await screen.findByRole("alertdialog");
		expect(dialog).toHaveTextContent(
			"This issue then stops. A new goal needs a new issue.",
		);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Cancel" }),
		);
		expect(sent).toEqual([]);
		await userEvent.click(option("No"));
		await userEvent.click(
			within(await screen.findByRole("alertdialog")).getByRole("button", {
				name: "Say no",
			}),
		);
		await waitFor(() => expect(sent).toHaveLength(1));
	});
});

describe("a question of a run", () => {
	const ASKED: Decision = {
		...MERGE,
		subject: {
			kind: "question",
			issue: 7,
			asker: { kind: "run", run: RUN.id },
		},
		question: "Which operators?",
		input: { kind: "write", suggestions: ["Both", "Only sums"] },
	};
	const open = async (decision = ASKED) => {
		show({ decisions: [decision], runs: [{ ...RUN, job: "build" }] });
		const app = openApp("/issues/7");
		await screen.findByRole("form", { name: decision.question });
		return app;
	};

	it("says which run asks, and one of core says so too", async () => {
		const { container, unmount } = await open();
		expect(screen.getByText("asks ada")).toHaveTextContent("Build asks ada");
		await expectNoAxeViolations(container);
		unmount();
		await openQuestion({
			...MERGE,
			subject: {
				kind: "question",
				issue: 7,
				asker: { kind: "core", run: RUN.id },
			},
		});
		expect(screen.getByText("Geonosis asks ada")).toBeVisible();
	});

	it.each([
		["a suggestion", null, "Both", { option: "Both", reason: null }],
		[
			"a suggestion with more words",
			"Sums first",
			"Both",
			{ option: "Both", reason: "Sums first" },
		],
		[
			"own words",
			"Only on integers",
			"Send answer",
			{ option: "Only on integers", reason: null },
		],
	])("takes %s", async (_, typed, button, answer) => {
		const sent = record(() => new HttpResponse(null, { status: 204 }));
		await open();
		if (typed !== null) await userEvent.type(ownAnswer(), typed);
		await userEvent.click(option(button));
		await waitFor(() =>
			expect(sent).toEqual([expect.objectContaining(answer)]),
		);
	});

	it("shows what the run said once for two of its questions", async () => {
		const other = { ...ASKED, id: GOAL.id, question: "Floats too?" };
		const summary = {
			kind: "shown",
			can_be_quoted: true,
			text: "I folded sums",
		} as const;
		show({ decisions: [ASKED, other], runs: [{ ...RUN, summary }] });
		openApp("/issues/7");
		const second = await screen.findByRole("button", { name: /Floats too\?/ });
		expect(screen.getAllByText("said")).toHaveLength(1);
		await userEvent.click(second);
		expect(screen.getAllByText("said")).toHaveLength(1);
	});

	it("takes only own words when there is no suggestion", async () => {
		const sent = record(() => new HttpResponse(null, { status: 204 }));
		await open({ ...ASKED, input: { kind: "write", suggestions: [] } });
		await userEvent.click(option("Send answer"));
		expect(await screen.findByText("This field is required.")).toBeVisible();
		expect(ownAnswer()).toHaveFocus();
		expect(sent).toEqual([]);
	});

	it.each(["Send answer", "Both"])(
		"keeps what was typed when %s comes too late",
		async (button) => {
			record(() => {
				show({ decisions: [answered(ASKED, null)] });
				return errorResponse("outdated");
			});
			await open();
			await userEvent.type(ownAnswer(), "Only on integers");
			await userEvent.click(option(button));
			await waitFor(() =>
				expect(screen.getByRole("status")).toHaveTextContent(
					/You wrote:.*Only on integers/,
				),
			);
		},
	);
});

describe("an open page", () => {
	it("shows the new state and the new history of the issue", async () => {
		startFakeClock();
		show({});
		openApp("/issues/7");
		expect(await findFacts("Status")).toHaveTextContent("Build");
		server.use(
			handleGetIssue({ body: makeIssue({ goal: 3, state: "ship" }) }),
			handleGetIssueHistory({
				body: {
					items: [
						{
							id: RUN.id,
							at: RUN.created_at,
							by: { kind: "app", name: "Geonosis", person: null },
							change: { kind: "advanced", from: "prove", to: "ship" },
						},
					],
					next: null,
				},
			}),
		);
		await tell();
		expect(await screen.findByText(/moved the issue/)).toBeVisible();
		expect(await findFacts("Status")).toHaveTextContent("Ship");
	});
});

describe("a question on the page of an issue", () => {
	it("about a goal comes with all words of the goal", async () => {
		const goal = makeGoal();
		const [first, second] = goal.text.criteria;
		if (!first || !second) throw new Error("the goal needs two criteria");
		goal.text.criteria.push({ ...second, id: "3", text: "It is fast" });
		show({
			goal,
			decisions: [GOAL],
			covers: [first, second].map(({ id, revision, text, check }) =>
				makeCover({
					covered: { kind: "criterion", id, revision },
					text,
					check,
				}),
			),
		});
		openApp("/issues/7");
		const criteria = await screen.findByRole("list", {
			name: "Criteria of the goal",
		});
		expect(within(criteria).getAllByRole("listitem")).toHaveLength(3);
		expect(criteria).toHaveTextContent("It is fast");
		expect(screen.getByText("poggle build --fold")).toBeVisible();
	});

	it("about the map comes with what would change, which shows only once", async () => {
		const question = {
			...MERGE,
			subject: { kind: "map_change", issue: 7 },
			question: "Can this issue change the map?",
		} as const;
		const planned: ChangeDetails["planned_map"] = [
			{ kind: "library_added", part: "poggle", library: "rich" },
		];
		const title = "What will move on the map";
		const plan = { ...RUN, job: "plan", status: "passed" } as const;
		show({
			decisions: [question],
			planned_map: planned,
			runs: [
				{
					...plan,
					id: MERGE.id,
					summary: { kind: "shown", can_be_quoted: true, text: "Earlier" },
				},
				{
					...plan,
					summary: {
						kind: "shown",
						can_be_quoted: true,
						text: "It adds a command",
					},
				},
				{
					...plan,
					id: GOAL.id,
					status: "failed",
					summary: { kind: "shown", can_be_quoted: true, text: "Too late" },
				},
			],
		});
		openApp("/issues/7");
		const list = await screen.findByRole("list", { name: title });
		expect(list).toHaveTextContent("poggle: richNew library");
		expect(
			screen.getByRole("heading", { name: title, level: 3 }),
		).toBeVisible();
		expect(screen.getByText("It adds a command")).toBeVisible();
		expect(screen.queryByText("Earlier")).toBeNull();
		expect(screen.queryByText("Too late")).toBeNull();
		expect(
			screen
				.getByRole("heading", { name: /Can this issue change the map/ })
				.compareDocumentPosition(list),
		).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
		expect(list.compareDocumentPosition(option("Yes"))).toBe(
			Node.DOCUMENT_POSITION_FOLLOWING,
		);

		record(() => {
			show({ decisions: [answered(question, "Fine")], planned_map: planned });
			return new HttpResponse(null, { status: 204 });
		});
		await writeReason("Fine");
		await userEvent.click(option("Yes"));
		await waitFor(() => expect(screen.queryByRole("form")).toBeNull());
		expect(
			screen.getByRole("heading", { name: title, level: 2 }),
		).toBeVisible();
	});

	it("about a merge comes with what is proven, also beside one about a goal", async () => {
		show({
			goal: makeGoal(),
			decisions: [GOAL, MERGE],
			covers: [makeCover()],
		});
		openApp("/issues/7");
		expect(await screen.findByText("Not proven")).toBeVisible();
	});

	it("appears while the page is open", async () => {
		startFakeClock();
		show({});
		openApp("/issues/7");
		await screen.findByRole("heading", { name: "What must be true" });
		expect(screen.queryByRole("form")).toBeNull();
		show({ decisions: [MERGE] });
		await tell();
		expect(
			await screen.findByRole("form", { name: MERGE.question }),
		).toBeVisible();
	});

	it("folds while another one is open, and opens when that one is answered", async () => {
		const other = { ...GOAL, question: "Do you want this map?" };
		show({ decisions: [MERGE, other] });
		openApp("/issues/7");
		await screen.findByRole("form", { name: MERGE.question });
		expect(screen.queryByRole("form", { name: other.question })).toBeNull();
		record(() => {
			show({ decisions: [answered(MERGE, "It works"), other] });
			return new HttpResponse(null, { status: 204 });
		});
		await writeReason("It works");
		await userEvent.click(option("Yes"));
		expect(
			await screen.findByRole("form", { name: other.question }),
		).toBeVisible();
	});

	it("stays open while a new one arrives before it", async () => {
		startFakeClock();
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		await openQuestion(MERGE);
		await writeReason("It wo", { user });
		show({
			decisions: [{ ...GOAL, question: "Do you want this map?" }, MERGE],
		});
		await tell();
		await screen.findByRole("button", { name: /Do you want this map/ });
		await user.keyboard("rks");
		expect(reason()).toHaveValue("It works");
	});

	it("that changes keeps what was typed for the one before", async () => {
		startFakeClock();
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		await openQuestion(MERGE);
		await writeReason("It works", { user });
		show({
			decisions: [{ ...MERGE, id: GOAL.id, version: "the second commit" }],
		});
		await tell();
		expect(await screen.findByText("It works")).toBeVisible();
		expect(screen.queryByRole("textbox")).toBeNull();

		const sent = record(() => new HttpResponse(null, { status: 204 }));
		await user.click(option("Yes"));
		const dialog = within(await screen.findByRole("alertdialog"));
		expect(sent).toEqual([]);
		await user.click(dialog.getByRole("button", { name: "Say yes" }));
		await waitFor(() =>
			expect(sent).toEqual([
				expect.objectContaining({ version: "the second commit" }),
			]),
		);
	});

	it("asks again before a yes when somebody answered the version before", async () => {
		startFakeClock();
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		await openQuestion(MERGE);
		const second = { id: GOAL.id, version: "2", question: "And this one?" };
		show({
			decisions: [answered(MERGE, "It works"), { ...MERGE, ...second }],
		});
		await tell();
		await screen.findByRole("form", { name: second.question });
		await user.click(option("Yes"));
		expect(await screen.findByRole("alertdialog")).toBeVisible();
	});

	it("needs one tap when another person no longer has to answer it", async () => {
		startFakeClock();
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		const sent = record(() => new HttpResponse(null, { status: 204 }));
		const other = { ...MERGE, id: GOAL.id };
		show({ decisions: [MERGE, other] });
		openApp("/issues/7");
		await screen.findByRole("form", { name: MERGE.question });
		show({ decisions: [other] });
		await tell();
		await waitFor(() =>
			expect(screen.queryByRole("button", { name: /Waits for/ })).toBeNull(),
		);
		await user.click(option("Yes"));
		await waitFor(() => expect(sent).toHaveLength(1));
	});

	it("that comes back still has what was typed", async () => {
		startFakeClock();
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		await openQuestion(MERGE);
		await writeReason("It works", { user });
		show({});
		await tell();
		expect(await screen.findByText(/You wrote/)).toBeVisible();
		show({ decisions: [MERGE] });
		await tell();
		const box = await screen.findByRole("textbox");
		expect(box).toHaveValue("It works");
		await user.clear(box);
		await user.keyboard("New");
		expect(reason()).toHaveValue("New");
	});

	it("that comes back keeps its draft, also after another page", async () => {
		const { router, queryClient } = await openQuestion(MERGE);
		await writeReason("It works");
		show({});
		await queryClient.invalidateQueries();
		await screen.findByText(/You wrote/);
		show({ decisions: [MERGE] });
		await queryClient.invalidateQueries();
		expect(await screen.findByRole("textbox")).toHaveValue("It works");
		await router.navigate({ to: "/settings/preferences" });
		await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
		await router.navigate({ to: "/issues/$number", params: { number: 7 } });
		expect(await screen.findByRole("textbox")).toHaveValue("It works");
	});

	it("keeps its draft away from another issue", async () => {
		record(() => {
			show({});
			return errorResponse("outdated");
		});
		const { router, queryClient } = await openQuestion(MERGE);
		await writeReason("Only for this one");
		await userEvent.click(option("Yes"));
		await screen.findByText(/You wrote/);
		await queryClient.query(
			issueChangeQueryOptions(router.options.context.client, 8),
		);
		server.use(
			handleGetIssue({ body: makeIssue({ number: 8, title: "Other" }) }),
		);
		await router.navigate({ to: "/issues/$number", params: { number: 8 } });
		await screen.findByRole("heading", { name: "Other" });
		expect(screen.queryByText(/You wrote/)).toBeNull();
	});
});

describe("a failed hidden check", () => {
	const FAILED: Decision = {
		...MERGE,
		subject: {
			kind: "failed_check",
			issue: 7,
			run: "01a2c1ba-0000-7000-8000-000000000009",
			found: { names: ["folds constants"], summary: "It kept 1 + 1" },
		},
		question: "A hidden check failed. Who was wrong?",
		input: {
			kind: "pick",
			options: ["the change is wrong", "the checks are wrong"],
		},
	};

	it("shows what failed and sends who was wrong", async () => {
		const sent = record(() => new HttpResponse(null, { status: 204 }));
		await openQuestion(FAILED);
		const failed = screen.getByRole("list", { name: "Failed checks" });
		expect(failed).toHaveTextContent("folds constants");
		expect(screen.getByText("It kept 1 + 1")).toBeVisible();
		await writeReason("It asks too much");
		await userEvent.click(option("The checks are wrong"));
		await waitFor(() =>
			expect(sent).toEqual([
				expect.objectContaining({ option: "the checks are wrong" }),
			]),
		);
	});
});

const askAboutGoal = async (approved: Goal["approved"]) => {
	show({ decisions: [GOAL], goal: makeGoal({ edit: 5, approved }) });
	openApp("/issues/7");
	await screen.findByRole("form", { name: GOAL.question });
	return screen.queryByRole("link", {
		name: "What changed since ada said yes",
	});
};

describe("a question about a goal", () => {
	it("leads to what changed since the newest yes", async () => {
		const link = await askAboutGoal([
			{ edit: 3, version: "the third goal" },
			{ edit: 1, version: "the first goal" },
		]);
		expect(link).toHaveAttribute("href", "/goals/3/versions/5?since=3");
	});

	it("has no such link without an earlier yes", async () => {
		expect(await askAboutGoal([])).toBeNull();
	});
});
