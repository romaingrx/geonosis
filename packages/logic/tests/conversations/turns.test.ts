import type { AtifRecord } from "@geonosis/api/types";
import { expect, test } from "vitest";
import { currentStep, turnsOf } from "../../src/conversations";
import { atifRecords } from "../../src/testing";

const shell = (command: string) => ({ shell_command: { command } });
const read = (path: string) => ({ file_read: { path } });
const write = (path: string) => ({ file_write: { path } });

function turnsWith(tool: string) {
	const run = atifRecords();
	return turnsOf([run.call("a", tool, shell("ls"))], true);
}

const unknownText = (kind: string) =>
	`unknown: ${JSON.stringify({ kind, line: { a: 1 } }, null, 2)}`;

const own = (kind: string): AtifRecord => ({
	type: "extension",
	extension: { namespace: "com.example", data: { kind, line: { a: 1 } } },
});

test("each message starts a turn, and its last words are the answer", () => {
	const run = atifRecords();
	const turns = turnsOf(
		[
			run.message("Fold constants"),
			run.words("I look first."),
			run.call("a", "Bash", shell("ls")),
			run.result("a", "fold.py"),
			run.words("It folds `+`."),
			run.message("Leave powers out"),
			run.words("I do."),
		],
		false,
	);

	expect(turns).toMatchObject([
		{
			message: undefined,
			steps: [
				{ kind: "told", text: "Fold constants" },
				{ kind: "said", text: "I look first." },
				{ id: "a" },
			],
			answer: { text: "It folds `+`." },
			startedAt: "2027-01-01T19:38:01.000Z",
			endedAt: "2027-01-01T19:38:05.000Z",
		},
		{
			message: "Leave powers out",
			steps: [{ kind: "said", text: "I do." }],
			answer: undefined,
			endedAt: undefined,
		},
	]);
});

test("a result joins its call, also when several tools ran at once", () => {
	const run = atifRecords();
	const [turn] = turnsOf(
		[
			run.message("Go"),
			run.call("slow", "Bash", shell("sleep 1")),
			run.call("fast", "Bash", shell("exit 3")),
			run.result("fast", "Exit code 3", true),
			run.result("slow", "done"),
			run.call("now", "Read", read("/work/fold.py")),
		],
		false,
	);

	expect(turn?.steps).toMatchObject([
		{ kind: "told" },
		{ id: "slow", state: "done", input: "sleep 1", output: "done" },
		{ id: "fast", state: "failed", output: "Exit code 3" },
		{ id: "now", state: "running", output: "" },
	]);
});

test("a tool that never answered has stopped once the run is over", () => {
	const run = atifRecords();
	const [turn] = turnsOf([run.call("a", "Bash", shell("sleep 9"))], true);

	expect(turn?.steps).toMatchObject([{ state: "stopped" }]);
});

test("the tally counts a file once, and each command and failure", () => {
	const run = atifRecords();
	const [turn] = turnsOf(
		[
			run.start({ environments: [{ cwd: "/work" }] }),
			run.call("1", "Read", read("/work/a.py")),
			run.call("2", "Read", read("/work/a.py")),
			run.call("3", "Write", write("/work/a.py"), { content: "a\nb", mode: 7 }),
			run.call("4", "Bash", shell("pytest")),
			run.result("4", "1 failed", true),
			run.call("5", "mcp__geonosis__ask", undefined, { question: "Sure?" }),
		],
		true,
	);

	expect(turn?.tally).toEqual({
		read: 1,
		changed: 1,
		ran: 1,
		used: 1,
		failed: 1,
	});
	expect(turn?.steps).toMatchObject([
		{ act: { kind: "read", path: "a.py" } },
		{ act: { kind: "read", path: "a.py" } },
		{
			act: { kind: "changed", path: "a.py" },
			input: "content:\na\nb\nmode: 7",
		},
		{ act: { kind: "ran", command: "pytest" } },
		{
			act: { kind: "used", tool: "mcp__geonosis__ask" },
			input: "question: Sure?",
		},
	]);
});

test("two harnesses with their own tool names give the same view", () => {
	expect(turnsWith("Bash")).toEqual(turnsWith("local_shell"));
});

test("a subagent works inside the turn that started it", () => {
	const main = atifRecords("main");
	const sub = atifRecords("sub");
	const before = [main.message("Go"), main.call("skill", "Skill")];
	const inside = [
		sub.start({}),
		sub.start({ parent_trajectory_id: "main" }),
		sub.message("Count"),
		sub.words("One file."),
	];

	expect(turnsOf([...inside, ...before], false)).toMatchObject([
		{
			steps: [
				{ kind: "told", text: "Go" },
				{ id: "skill" },
				{ kind: "told", text: "Count" },
				{ kind: "said", text: "One file." },
			],
		},
	]);
});

test("no record is lost, and what a harness notes for itself stays out", () => {
	const run = atifRecords();
	const [turn] = turnsOf(
		[
			run.message("Go"),
			own("bookkeeping"),
			own("unknown"),
			own("broken"),
			run.thought("Hm."),
			run.thought(),
			run.shortened("So far"),
			run.shortened(),
			own("end"),
		],
		true,
	);

	const steps = turn?.steps.map((step) =>
		step.kind === "tool" ? step.id : `${step.kind}: ${step.text}`,
	);
	expect(steps).toEqual([
		"told: Go",
		unknownText("unknown"),
		unknownText("broken"),
		"thought: Hm.",
		"shortened: So far",
	]);
});

test("a large result comes in pieces, which can end inside a line", () => {
	const run = atifRecords();
	const [turn] = turnsOf(
		[
			run.call("a", "Bash", shell("seq 3")),
			run.result("a", "1\n2"),
			run.result("a", "0\n3"),
		],
		false,
	);

	expect(turn?.steps).toMatchObject([{ state: "done", output: "1\n20\n3" }]);
});

test("a message that waited for a tool stands after it", () => {
	const run = atifRecords();
	const task = run.message("Fold constants");
	const message = run.message("Leave powers out");
	const records = [
		task,
		run.call("a", "Bash", shell("pytest")),
		run.result("a", "1 passed"),
		message,
		run.words("I do."),
	];

	expect(turnsOf(records, true)).toMatchObject([
		{
			steps: [{ kind: "told" }, { id: "a" }],
			endedAt: "2027-01-01T19:38:04.000Z",
		},
		{ message: "Leave powers out", startedAt: "2027-01-01T19:38:04.000Z" },
	]);
});

test("a record before the task is no turn of its own", () => {
	const run = atifRecords();
	const turns = turnsOf(
		[own("unknown"), run.message("Fold constants"), run.words("I do.")],
		true,
	);

	expect(turns).toMatchObject([
		{
			message: undefined,
			steps: [{ kind: "unknown" }, { kind: "told" }],
			startedAt: "2027-01-01T19:38:01.000Z",
		},
	]);
});

test("a part that is no text is not lost", () => {
	const run = atifRecords();
	const shown = run.message("See this");
	if (shown.type !== "event" || !("step" in shown.event))
		throw new Error("A message is a step.");
	shown.event.step.content = [
		{ data: { type: "server_tool_use" } },
		{ source: { media_type: "image/png", uri: "data:image/png;base64,iVBO" } },
	];

	const [turn] = turnsOf([shown, run.words("I do.")], true);

	expect(turn?.steps).toMatchObject([
		{ kind: "unknown", text: '{\n  "type": "server_tool_use"\n}' },
		{ kind: "unknown", text: "image/png" },
	]);
});

test("the agent is at the tool that still runs, not at the one that came last", () => {
	const run = atifRecords();
	const [turn] = turnsOf(
		[
			run.call("slow", "Bash", shell("pytest")),
			run.call("fast", "Read", read("a")),
			run.result("fast", "a"),
		],
		false,
	);

	expect(currentStep(turn?.steps ?? [])).toMatchObject({ id: "slow" });
});
