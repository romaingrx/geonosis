import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
	handleGetRunAtif,
} from "@geonosis/api/msw";
import type { AtifRecord } from "@geonosis/api/types";
import type { Run } from "@geonosis/logic/issues";
import { atifRecords, errorResponse, makeIssue } from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { setupApp } from "../app";
import { NO_CHANGE } from "./no-change";

const { server, openApp } = setupApp();

const AT = "2027-01-01T19:38:00Z";
const ID = "01a2c1ba-0000-7000-8000-000000000001";

const AT_WORK: Run = {
	id: ID,
	product: "poggle",
	issue: { number: 7, attempt: 1 },
	job: "build",
	place: { kind: "pod" },
	status: "started",
	agent: null,
	conversation: { state: "incomplete", bytes: 10 },
	model_answered: null,
	cost_micro_usd: null,
	description: null,
	summary: null,
	created_at: AT,
};

const ENDED: Run = {
	...AT_WORK,
	status: "passed",
	conversation: { state: "complete", bytes: 10 },
	summary: { kind: "shown", can_be_quoted: false, text: "Constants fold." },
};

const END: AtifRecord = {
	type: "extension",
	extension: {
		namespace: "https://github.com/romaingrx/geonosis",
		data: { kind: "end" },
	},
};

const events = atifRecords();
const RECORDS = [
	events.message("Fold constants"),
	events.call("1", "Read", { file_read: { path: "fold.py" } }),
];
const TESTS = [
	events.result("1", "def fold(): ..."),
	events.call("2", "Bash", { shell_command: { command: "pytest" } }),
];

function show(run: Run, issue = makeIssue()) {
	server.use(
		handleGetIssue({ body: issue }),
		handleGetIssueChange({ body: { ...NO_CHANGE, runs: [run] } }),
		handleGetIssueHistory({
			body: {
				items: [
					{
						id: "01a2c1ba-0000-7000-8000-000000000009",
						at: AT,
						by: { kind: "app", name: "Geonosis", person: null },
						change:
							run.status === "started"
								? { kind: "run_started", run: ID, job: "build" }
								: {
										kind: "run_ended",
										run: ID,
										job: "build",
										outcome: "passed",
										cause: null,
									},
					},
				],
				next: null,
			},
		}),
	);
}

/** Gives the records after the place that the page has. */
function keep(records: ReadonlyArray<AtifRecord>) {
	server.use(
		handleGetRunAtif(({ request }) => {
			const cursor = new URL(request.url).searchParams.get("cursor");
			return HttpResponse.json({
				items: records.slice(Number(cursor ?? 0)),
				next: String(records.length),
				is_current: true,
			});
		}),
	);
}

const panel = () => screen.findByRole("complementary", { name: "Build" });

beforeEach(() => {
	show(AT_WORK);
	keep(RECORDS);
});

it("shows what the agent does now on the issue, and opens its conversation", async () => {
	const { router } = openApp("/issues/7");

	await userEvent.click(
		await screen.findByRole("link", { name: "Reading fold.py" }),
	);

	const conversation = within(await panel());
	expect(
		conversation.getByRole("button", { name: /^Work.*read 1 file$/ }),
	).toBeVisible();
	expect(router.state.location.search).toEqual({ run: ID });

	await userEvent.keyboard("{Escape}");
	await waitFor(() => expect(router.state.location.search).toEqual({}));
});

it("shows a new step without a click", async () => {
	vi.useFakeTimers({ shouldAdvanceTime: true });
	onTestFinished(() => void vi.useRealTimers());
	openApp("/issues/7");
	await screen.findByRole("link", { name: "Reading fold.py" });

	keep([...RECORDS, ...TESTS]);
	await act(() => vi.advanceTimersByTimeAsync(15_000));

	expect(
		await screen.findByRole("link", { name: "Running pytest" }),
	).toBeVisible();
});

it("names the agent and what it cost, beside an issue that stays readable", async () => {
	const agent = {
		role: "builder",
		harness: "claude-code",
		provider: "anthropic",
		model: "claude-opus-5-6",
		effort: null,
	} as const;
	show({ ...ENDED, agent, cost_micro_usd: 310_000 });
	openApp(`/issues/7?run=${ID}`);

	const conversation = within(await panel());
	expect(conversation.getByText("Claude Code")).toBeVisible();
	expect(conversation.getByText("$0.31")).toBeVisible();
	expect(screen.getByRole("heading", { level: 1 })).toBeVisible();
});

it("gives the focus back to the line that opened it", async () => {
	openApp("/issues/7");
	const line = await screen.findByRole("link", { name: "Reading fold.py" });
	await userEvent.click(line);

	await userEvent.click(
		within(await panel()).getByRole("button", { name: "Close" }),
	);

	expect(line).toHaveFocus();
	expect(screen.queryByRole("complementary", { name: "Build" })).toBeNull();
});

describe("after the run", () => {
	it("shows the whole conversation, from a line under what the run said", async () => {
		show(ENDED, makeIssue({ state: "closed" }));
		keep([...RECORDS, ...TESTS, END]);
		openApp("/issues/7");

		await userEvent.click(
			await screen.findByRole("button", { name: /ended Build/ }),
		);
		await userEvent.click(
			screen.getByRole("link", { name: "Read the whole conversation" }),
		);

		const conversation = within(await panel());
		expect(conversation.getByText("Constants fold.")).toBeVisible();
		expect(conversation.queryByText(/missing/)).toBeNull();
		await expectNoAxeViolations(screen.getByRole("main"));
	});

	it("says that the end is missing", async () => {
		show({ ...ENDED, conversation: { state: "incomplete", bytes: 10 } });
		openApp(`/issues/7?run=${ID}`);

		expect(
			await screen.findByText("The end of this conversation is missing."),
		).toBeVisible();
	});

	it("keeps it hidden until the issue is closed", async () => {
		const ask = vi.fn();
		server.use(
			handleGetRunAtif(() => {
				ask();
				return errorResponse("not_ready");
			}),
		);
		show({ ...ENDED, conversation: { state: "hidden", bytes: 10 } });
		openApp(`/issues/7?run=${ID}`);

		expect(
			within(await panel()).getByText("Hidden until this issue is closed."),
		).toBeVisible();
		expect(ask).not.toHaveBeenCalled();
	});
});

it("says why it cannot show a conversation", async () => {
	server.use(handleGetRunAtif(() => errorResponse("internal")));
	openApp(`/issues/7?run=${ID}`);

	expect(
		await within(await panel()).findByRole("button", { name: "Retry" }),
	).toBeVisible();
});
