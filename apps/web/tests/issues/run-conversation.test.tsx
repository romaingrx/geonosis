import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
	handleGetRunAtif,
	handleGetRunMessages,
	handleWriteMessage,
} from "@geonosis/api/msw";
import type { AtifRecord, NewMessage } from "@geonosis/api/types";
import type { Message } from "@geonosis/logic/conversations";
import type { Run } from "@geonosis/logic/issues";
import { atifRecords, errorResponse, makeIssue } from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { setupApp } from "../app";
import { NO_CHANGE } from "./no-change";

const { server, openApp, tell } = setupApp();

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
	setup: null,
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

/** The messages that core has, and whether the person can write one more. */
function mail(items: ReadonlyArray<Message>, can_write = true) {
	server.use(handleGetRunMessages({ body: { items: [...items], can_write } }));
}

const panel = () => screen.findByRole("complementary", { name: "Build" });

beforeEach(() => {
	show(AT_WORK);
	keep(RECORDS);
	mail([], false);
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
	await tell({ kind: "conversation", run: ID });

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

const card = async () =>
	(await screen.findByText(/Leave powers out/)).closest("article");
const field = () => screen.findByRole("textbox", { name: "Message" });

describe("writing to the agent", () => {
	const MESSAGE: Message = {
		id: "01a2c1ba-0000-7000-8000-0000000000aa",
		run: ID,
		text: "Leave powers out\nThey get huge.",
		by: "ada",
		at: "2027-01-01T19:38:02Z",
		read: null,
	};
	const READ = { run: ID, at: "2027-01-01T19:38:05Z" };

	it("sends the words as they are, and shows them as sent", async () => {
		const sent: NewMessage[] = [];
		mail([]);
		server.use(
			handleWriteMessage(async ({ request }) => {
				const { id, text } = await request.json();
				sent.push({ id, text });
				if (sent.length === 1) return errorResponse("internal");
				mail([{ ...MESSAGE, id, text }]);
				return HttpResponse.json({ ...MESSAGE, id, text }, { status: 201 });
			}),
		);
		openApp(`/issues/7?run=${ID}`);

		await userEvent.type(await field(), "/clear Leave powers out");
		await userEvent.click(screen.getByRole("button", { name: /^Send/ }));
		expect(await screen.findByRole("alert")).toBeVisible();
		expect(await field()).toHaveValue("/clear Leave powers out");

		await userEvent.keyboard("{Control>}{Enter}{/Control}");
		await waitFor(async () => expect(await field()).toHaveValue(""));

		expect(await card()).toHaveTextContent(/^ADadasent, read after this step/);
		expect(sent.map(({ text }) => text)).toEqual([
			"/clear Leave powers out",
			"/clear Leave powers out",
		]);
		// It stays one message when the first answer got lost.
		expect(new Set(sent.map(({ id }) => id)).size).toBe(1);
		await expectNoAxeViolations(screen.getByRole("main"));
	});

	it("sends other words as another message, because core may have the first", async () => {
		const sent: string[] = [];
		mail([]);
		server.use(
			handleWriteMessage(async ({ request }) => {
				sent.push((await request.json()).id);
				return errorResponse("internal");
			}),
		);
		openApp(`/issues/7?run=${ID}`);

		await userEvent.type(await field(), "Leave powers out");
		await userEvent.click(screen.getByRole("button", { name: /^Send/ }));
		await screen.findByRole("alert");
		await userEvent.type(await field(), ", please");
		await userEvent.click(screen.getByRole("button", { name: /^Send/ }));

		await waitFor(() => expect(new Set(sent).size).toBe(2));
	});

	it("keeps an unsent message of each run until the person leaves the issue", async () => {
		const other = { ...AT_WORK, id: "01a2c1ba-0000-7000-8000-000000000002" };
		mail([]);
		server.use(
			handleGetIssueChange({ body: { ...NO_CHANGE, runs: [AT_WORK, other] } }),
		);
		const { router } = openApp(`/issues/7?run=${ID}`);
		const go = (run?: string) =>
			act(() =>
				router.navigate({
					to: "/issues/$number",
					params: { number: 7 },
					search: { run },
				}),
			);
		await userEvent.type(await field(), "Leave powers out");

		await go(other.id);
		expect(await field()).toHaveValue("");
		await go(ID);
		expect(await field()).toHaveValue("Leave powers out");

		await go();
		expect(screen.queryByText("Discard changes?")).toBeNull();
		void router.navigate({ to: "/issues" });
		expect(await screen.findByText("Discard changes?")).toBeVisible();
	});

	it("shows a message where the agent read it, in the words of the person", async () => {
		const told = atifRecords();
		const before = [
			told.message("Fold constants"),
			told.call("1", "Read", { file_read: { path: "fold.py" } }),
		];
		const message = told.message(
			"A person wrote to you.\n\n> Leave powers out",
		);
		if (message.type !== "event") throw new Error("A message is an event.");
		message.event.event_id = MESSAGE.id;
		keep([
			...before,
			message,
			told.call("2", "Bash", { shell_command: { command: "pytest" } }),
		]);
		mail([{ ...MESSAGE, read: READ }]);
		openApp(`/issues/7?run=${ID}`);

		expect(await card()).toHaveTextContent(/^ADadaread /);
		expect(screen.queryByText(/A person wrote to you/)).toBeNull();
		expect(await panel()).toHaveTextContent(
			/read 1 file.*Leave powers out.*ran 1 command/,
		);
	});

	it("says what the agent did not read before it ended", async () => {
		show(ENDED);
		mail([MESSAGE], false);
		openApp(`/issues/7?run=${ID}`);

		expect(await card()).toHaveTextContent(/^ADadanot read/);
		expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
	});

	it("says that the next run read it", async () => {
		show(ENDED);
		mail(
			[{ ...MESSAGE, read: { ...READ, run: `${ID.slice(0, -1)}2` } }],
			false,
		);
		openApp(`/issues/7?run=${ID}`);

		expect(await card()).toHaveTextContent(/^ADadaread by the next run/);
	});

	it("keeps the words that came too late", async () => {
		mail([]);
		server.use(
			handleWriteMessage(() => {
				mail([], false);
				return errorResponse("run_ended");
			}),
		);
		openApp(`/issues/7?run=${ID}`);

		await userEvent.type(await field(), "Leave powers out");
		await userEvent.click(screen.getByRole("button", { name: /^Send/ }));

		expect(await screen.findByRole("alert")).toBeVisible();
		expect(await field()).toHaveValue("Leave powers out");
	});

	it("takes no message with more than 4,000 characters", async () => {
		mail([]);
		openApp(`/issues/7?run=${ID}`);

		await userEvent.click(await field());
		await userEvent.paste("é".repeat(4001));
		await userEvent.click(screen.getByRole("button", { name: /^Send/ }));

		await waitFor(async () => expect(await field()).toBeInvalid());
	});
});
