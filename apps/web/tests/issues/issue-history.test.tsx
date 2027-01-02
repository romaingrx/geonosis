import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
} from "@geonosis/api/msw";
import type { IssueEvent, IssuePlan } from "@geonosis/logic/issues";
import { errorResponse, makeIssue } from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { setupApp } from "../app";
import { NO_CHANGE } from "./no-change";

const { server, openApp, tell } = setupApp();

type Change = IssueEvent["change"];

const ADA = { kind: "person", name: "ada" } as const;
const CORE = { kind: "app", name: "Geonosis", person: null } as const;
const FACTORY = { kind: "app", name: "Factory", person: "ada" } as const;

const RUN = "01a2c1ba-0000-7000-8000-000000000001";
const DECISION = "01a2c1ba-0000-7000-8000-000000000002";

const PLAN: IssuePlan = {
	covers: [{ kind: "criterion", id: "folds", revision: 1 }],
	repos: ["ada/poggle"],
	map_change: [],
	blocked_by: [],
};

let count = 0;

function event(change: Change, by: IssueEvent["by"] = CORE): IssueEvent {
	count += 1;
	const id = `01a2c1ba-0000-7000-8000-1${String(count).padStart(11, "0")}`;
	return { id, at: "2026-12-29T10:00:00Z", by, change };
}

function answer(...items: IssueEvent[]) {
	return handleGetIssueHistory({ body: { items, next: null } });
}

const failure = () => handleGetIssueHistory(() => errorResponse("internal"));

async function openHistory() {
	const app = openApp("/issues/7");
	await screen.findByRole("heading", { name: "Draw the map" });
	return app;
}

async function findLines() {
	const history = await screen.findByRole("list", { name: "Activity" });
	return within(history).getAllByRole("listitem");
}

async function findLine() {
	const [line] = await findLines();
	return line;
}

beforeEach(() => {
	server.use(
		handleGetIssueChange({ body: NO_CHANGE }),
		handleGetIssue({ body: makeIssue() }),
	);
});

const asked = {
	kind: "asked",
	decision: DECISION,
	question: "Which color?",
} as const;
const answered = {
	kind: "answered",
	decision: DECISION,
	question: "Which color?",
	reason: { kind: "shown", text: "Because" },
} as const;

const LINES: ReadonlyArray<[string, IssueEvent]> = [
	["ada created the issue", event({ kind: "created" }, ADA)],
	[
		"Geonosis moved the issue: Plan → Build",
		event({ kind: "advanced", from: "plan", to: "build" }),
	],
	[
		"Geonosis sent the issue back: Build → Plan",
		event({ kind: "went_back", from: "build", to: "plan", failed: false }),
	],
	[
		"Geonosis sent the issue back after a failure: Prove → Build",
		event({ kind: "went_back", from: "prove", to: "build", failed: true }),
	],
	[
		"Reason: required checks of the repo failed",
		event({
			kind: "set_back",
			because: { kind: "required_checks", run: RUN },
		}),
	],
	[
		"Geonosis changed the owner: bob → ada",
		event({ kind: "reassigned", from: "bob", to: "ada" }),
	],
	[
		"ada changed the setup of the agents: version 1 → version 2",
		event({ kind: "setup_moved", from: 1, to: 2 }, ADA),
	],
	[
		"Geonosis passed a question on: bob → ada: Which color?",
		event({
			kind: "question_reassigned",
			decision: DECISION,
			question: "Which color?",
			from: "bob",
			to: "ada",
		}),
	],
	[
		"ada closed the issue without a change: Plan → Closed",
		event({ kind: "dropped", from: "plan", reason: "Because" }, ADA),
	],
	[
		"ada answered The checks are wrong: Who was wrong?",
		event(
			{
				...answered,
				topic: "failed_check",
				question: "Who was wrong?",
				option: "the checks are wrong",
			},
			ADA,
		),
	],
	[
		"Factory for ada made the same plan again",
		event({ kind: "planned", from: PLAN, to: PLAN }, FACTORY),
	],
	[
		"Factory for ada made an empty plan",
		event(
			{
				kind: "planned",
				from: null,
				to: { ...PLAN, covers: [], repos: [] },
			},
			FACTORY,
		),
	],
	[
		"Geonosis asked for Build",
		event({ kind: "run_asked", run: RUN, job: "build" }),
	],
	[
		"Geonosis started Build",
		event({ kind: "run_started", run: RUN, job: "build" }),
	],
	[
		"Factory for ada ended Build: Passed",
		event(
			{
				kind: "run_ended",
				run: RUN,
				job: "build",
				outcome: "passed",
				cause: null,
			},
			FACTORY,
		),
	],
	[
		"Geonosis ended Build: Broken, its pod is gone",
		event({
			kind: "run_ended",
			run: RUN,
			job: "build",
			outcome: "broken",
			cause: "lost",
		}),
	],
	[
		"Geonosis asked ada to approve the merge",
		event({ ...asked, topic: "merge", person: "ada" }),
	],
	[
		"Geonosis asked ada: Which color?",
		event({ ...asked, topic: "question", person: "ada" }),
	],
	[
		"ada approved the merge",
		event({ ...answered, topic: "merge", option: "yes" }, ADA),
	],
	[
		"ada refused the merge",
		event({ ...answered, topic: "merge", option: "no" }, ADA),
	],
	[
		"ada answered violet: Which color?",
		event({ ...answered, topic: "question", option: "violet" }, ADA),
	],
	[
		"The reason stays hidden until the issue is closed.",
		event(
			{
				...answered,
				topic: "failed_check",
				option: "the change is wrong",
				reason: { kind: "hidden" },
			},
			ADA,
		),
	],
];

describe("the history of an issue", () => {
	it.each([
		event(
			{
				...answered,
				topic: "merge",
				option: "yes",
				reason: { kind: "shown", text: "It is **fast**" },
			},
			ADA,
		),
		event({ kind: "dropped", from: "plan", reason: "It is **fast**" }, ADA),
	])("shows the Markdown of a reason: $change.kind", async (line) => {
		server.use(answer(line));
		await openHistory();
		expect((await screen.findByText("fast")).tagName).toBe("STRONG");
	});

	it.each(LINES)("says: %s", async (sentence, line) => {
		server.use(answer(line));
		await openHistory();
		expect(await findLine()).toHaveTextContent(sentence);
	});

	it("leaves out the reason that a yes does not have", async () => {
		server.use(
			answer(
				event(
					{ ...answered, topic: "merge", option: "yes", reason: null },
					ADA,
				),
			),
		);
		await openHistory();
		const line = await findLine();
		expect(line).toHaveTextContent("ada approved the merge");
		expect(line).not.toHaveTextContent(/stays hidden|Because/);
	});

	it("shows the end of a run before and after it moved", async () => {
		server.use(
			answer(
				event({
					kind: "run_renewed",
					run: RUN,
					job: "build",
					from: "2026-12-30T10:00:00Z",
					to: "2026-12-31T10:00:00Z",
				}),
			),
		);
		await openHistory();
		expect(await findLine()).toHaveTextContent(
			/moved the end of Build: Dec 30, 2026.* → Dec 31, 2026/,
		);
	});

	it("opens a plan on what it says, and a later one on what is new", async () => {
		const later: IssuePlan = {
			...PLAN,
			covers: [{ kind: "criterion", id: "folds", revision: 2 }],
			map_change: [
				{ kind: "promise_changed", promise: "starts-fast", text: null },
				{ kind: "link_added", from: "compiler", to: "folder" },
			],
			blocked_by: [3, 2],
		};
		server.use(
			answer(
				event(
					{ kind: "planned", from: { ...PLAN, blocked_by: [2, 3] }, to: later },
					FACTORY,
				),
				event({ kind: "planned", from: null, to: PLAN }, FACTORY),
			),
		);
		const { container } = await openHistory();
		const [changed, made] = await findLines();
		await userEvent.click(
			await screen.findByRole("button", { name: /changed the plan/ }),
		);
		expect(changed).toHaveTextContent("folds v1 → folds v2");
		expect(changed).toHaveTextContent(
			"None → + compiler uses folder, − starts-fast",
		);
		expect(changed).not.toHaveTextContent("ada/poggle");
		expect(changed).not.toHaveTextContent("#2");
		await userEvent.click(
			screen.getByRole("button", { name: /made the plan/ }),
		);
		expect(made).toHaveTextContent("Reposada/poggle");
		await expectNoAxeViolations(container);
	});

	it("shows the steps of one run as one line that opens", async () => {
		server.use(
			answer(
				event({
					kind: "run_ended",
					run: RUN,
					job: "build",
					outcome: "passed",
					cause: null,
				}),
				event({ kind: "run_started", run: RUN, job: "build" }),
				event({ kind: "created" }, ADA),
				event({ kind: "run_asked", run: RUN, job: "build" }),
			),
		);
		await openHistory();
		const run = await screen.findByRole("button", { name: /ended Build/ });
		expect(await findLines()).toHaveLength(2);
		expect(screen.queryByText(/started/)).toBeNull();
		await userEvent.click(run);
		expect(screen.getByText(/started/)).toBeVisible();
		expect(screen.getByText(/asked for/)).toBeVisible();
	});

	it("keeps a run open when its next step arrives", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		onTestFinished(() => void vi.useRealTimers());
		const steps = [
			event({ kind: "run_started", run: RUN, job: "build" }),
			event({ kind: "run_asked", run: RUN, job: "build" }),
		];
		server.use(answer(...steps));
		await openHistory();
		await userEvent.click(
			await screen.findByRole("button", { name: /started Build/ }),
		);
		const ended = event({
			kind: "run_ended",
			run: RUN,
			job: "build",
			outcome: "passed",
			cause: null,
		});
		server.use(answer(ended, ...steps));
		await tell();
		const run = await screen.findByRole("button", { name: /ended Build/ });
		expect(run).toHaveFocus();
		expect(run).toHaveAttribute("aria-expanded", "true");
		expect(screen.getByText(/asked for/)).toBeVisible();
	});

	it("keeps an open run in the list when newer events arrive", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		onTestFinished(() => void vi.useRealTimers());
		const steps = [
			event({ kind: "run_started", run: RUN, job: "build" }),
			event({ kind: "run_asked", run: RUN, job: "build" }),
		];
		server.use(answer(...steps));
		await openHistory();
		const run = await screen.findByRole("button", { name: /started Build/ });
		await userEvent.click(run);
		const newer = Array.from({ length: 6 }, () =>
			event({ kind: "reassigned", from: "bob", to: "ada" }),
		);
		server.use(answer(...newer, ...steps));
		await tell();
		await waitFor(() =>
			expect(screen.getAllByText(/changed the owner/)).toHaveLength(6),
		);
		expect(run).toHaveAttribute("aria-expanded", "true");
		await userEvent.click(run);
		expect(run).toHaveFocus();
	});

	it("loads older events, and keeps the others when that fails", async () => {
		const newest = event({ kind: "advanced", from: "plan", to: "build" });
		server.use(handleGetIssueHistory({ body: { items: [newest], next: "5" } }));
		await openHistory();
		const more = await screen.findByRole("button", { name: "Load more" });
		server.use(failure());
		await userEvent.click(more);
		const retry = await screen.findByRole("button", { name: "Retry" });
		expect(screen.getByText(/moved the issue/)).toBeVisible();

		const cursors: unknown[] = [];
		server.use(
			handleGetIssueHistory(({ request }) => {
				cursors.push(new URL(request.url).searchParams.get("cursor"));
				return HttpResponse.json({
					items: [event({ kind: "created" }, ADA)],
					next: null,
				});
			}),
		);
		await userEvent.click(retry);
		expect(await screen.findByText(/created the issue/)).toBeVisible();
		expect(cursors).toEqual(["5"]);
		expect(screen.getByText(/moved the issue/)).toBeVisible();
		expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
	});

	it("starts with the newest five, and shows the rest when asked", async () => {
		server.use(
			handleGetIssueHistory({
				body: {
					items: Array.from({ length: 6 }, () =>
						event({ kind: "reassigned", from: "bob", to: "ada" }),
					),
					next: "6",
				},
			}),
		);
		await openHistory();
		expect(await findLines()).toHaveLength(5);
		expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
		await userEvent.click(
			screen.getByRole("button", { name: "Show earlier activity" }),
		);
		expect(await findLines()).toHaveLength(6);
		expect(screen.getByRole("button", { name: "Load more" })).toBeVisible();
	});

	it("still says that the next page failed when it folds", async () => {
		const items = Array.from({ length: 6 }, () => event({ kind: "created" }));
		server.use(handleGetIssueHistory({ body: { items, next: "6" } }));
		await openHistory();
		await userEvent.click(
			await screen.findByRole("button", { name: "Show earlier activity" }),
		);
		server.use(failure());
		await userEvent.click(screen.getByRole("button", { name: "Load more" }));
		await screen.findByRole("button", { name: "Retry" });
		await userEvent.click(
			screen.getByRole("button", { name: "Show only the newest" }),
		);
		expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
	});

	it("folds again after its oldest run was open", async () => {
		server.use(
			answer(
				...Array.from({ length: 6 }, () =>
					event({ kind: "reassigned", from: "bob", to: "ada" }),
				),
				event({ kind: "run_started", run: RUN, job: "build" }),
				event({ kind: "run_asked", run: RUN, job: "build" }),
			),
		);
		await openHistory();
		await userEvent.click(
			await screen.findByRole("button", { name: "Show earlier activity" }),
		);
		await userEvent.click(
			screen.getByRole("button", { name: /started Build/ }),
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Show only the newest" }),
		);
		expect(await findLines()).toHaveLength(5);
	});

	it("shows everything that a person asks for", async () => {
		const items = Array.from({ length: 5 }, () => event({ kind: "created" }));
		server.use(handleGetIssueHistory({ body: { items, next: "5" } }));
		await openHistory();
		const more = await screen.findByRole("button", { name: "Load more" });
		server.use(answer(event({ kind: "created" }, ADA)));
		await userEvent.click(more);
		await waitFor(async () => expect(await findLines()).toHaveLength(6));
	});

	it("fails without the rest of the page, and loads again", async () => {
		server.use(failure());
		await openHistory();
		const retry = await screen.findByRole("button", { name: "Retry" });
		expect(screen.getByRole("heading", { name: "Draw the map" })).toBeVisible();
		server.use(answer(event({ kind: "created" }, ADA)));
		await userEvent.click(retry);
		expect(await screen.findByText(/created the issue/)).toBeVisible();
	});
});
