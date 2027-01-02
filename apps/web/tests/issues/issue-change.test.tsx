import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueCode,
	handleGetIssueHistory,
	handleGetMap,
} from "@geonosis/api/msw";
import { heldResponse } from "@geonosis/api/testing";
import type {
	ChangeDetails,
	Decision,
	IssueEvent,
	Run,
} from "@geonosis/logic/issues";
import type { MapDifference } from "@geonosis/logic/maps";
import {
	errorResponse,
	makeCover,
	makeDescription,
	makeGoal,
	makeIssue,
} from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { setupApp } from "../app";
import { findFact } from "./facts";
import { changedCode } from "./merge";
import { NO_CHANGE } from "./no-change";

const { server, openApp } = setupApp();

const AT = "2026-12-29T10:00:00Z";
const BASE = "1111111111111111111111111111111111111111";
const HEAD = "07d3d138e31274711e08c69b2a93ff632ed9cb4d";

const PLANNED: MapDifference[] = [
	{ kind: "part_added", part: "delivery" },
	{ kind: "link_added", from: "checkout", to: "delivery" },
];

const MERGE: Decision = {
	id: "01a2c1ba-0000-7000-8000-000000000001",
	product: "shop",
	subject: {
		kind: "merge",
		issue: 7,
		code: [{ repo: "ada/shop", base: BASE, head: HEAD, title: null }],
	},
	version: HEAD,
	question: "Do you want to merge this?",
	input: { kind: "pick", options: ["yes", "no"] },
	state: { kind: "open", asked: "ada" },
};

const GOAL: Decision = {
	...MERGE,
	id: "01a2c1ba-0000-7000-8000-000000000002",
	subject: { kind: "goal", goal: 1 },
	question: "Do you want this goal?",
	state: {
		kind: "answered",
		asked: "ada",
		answer: {
			option: "yes",
			reason: { kind: "shown", text: "Good" },
			by: { kind: "person", login: "ada" },
			at: AT,
		},
	},
};

const RUN: Run = {
	id: "01a2c1ba-0000-7000-8000-000000000003",
	product: "shop",
	issue: { number: 7, attempt: 1 },
	job: "build",
	place: { kind: "pod" },
	status: "passed",
	agent: null,
	conversation: null,
	model_answered: null,
	cost_micro_usd: 410_000,
	description: null,
	summary: {
		kind: "shown",
		can_be_quoted: true,
		text: "Added the part delivery.",
	},
	created_at: AT,
};

const CHANGE = {
	goal: makeGoal({
		number: 1,
		product: "shop",
		version: GOAL.version,
		text: {
			...makeGoal().text,
			outcome: "People see the date",
			why: "They cancel",
		},
	}),
	covers: [
		makeCover({ is_proven: true }),
		makeCover({
			covered: { kind: "promise", id: "late", text: "It shows a delay" },
			text: "It shows a delay",
			check: null,
		}),
	],
	planned_map: PLANNED,
	proof: { code: [{ repo: "ada/shop", commit: HEAD }], map: PLANNED },
	decisions: [GOAL, MERGE],
	runs: [RUN],
	comments: [],
	description: makeDescription(),
} satisfies ChangeDetails;

function ended({ id, job, status }: Run): IssueEvent[] {
	if (status === "asked" || status === "started") return [];
	return [
		{
			id,
			at: AT,
			by: { kind: "app", name: "Geonosis", person: null },
			change: { kind: "run_ended", run: id, job, outcome: status, cause: null },
		},
	];
}

async function openChange(change: Partial<ChangeDetails> = {}) {
	const body = { ...CHANGE, ...change };
	server.use(
		handleGetIssueChange({ body }),
		handleGetIssueHistory({
			body: { items: body.runs.flatMap(ended), next: null },
		}),
	);
	const app = openApp("/issues/7");
	await screen.findByRole("heading", { name: "What must be true" });
	return app;
}

const rows = (name: string) =>
	within(screen.getByRole("list", { name })).getAllByRole("listitem");

const goalAt = (version: string) => ({ ...CHANGE.goal, version });

const answersToGoal = () =>
	screen
		.getAllByText(/^ada (approved|refused)/)
		.map((line) => line.textContent.split(",")[0]);

beforeEach(() => {
	server.use(
		handleGetIssue({
			body: makeIssue({
				product: "shop",
				title: "Show the date",
				state: "ship",
				goal: 1,
			}),
		}),
		handleGetIssueHistory({ body: { items: [], next: null } }),
		handleGetMap(() => errorResponse("map_not_found")),
		handleGetIssueCode({ body: changedCode() }),
	);
});

describe("the change on the page of an issue", () => {
	it("shows why, what is proven and what waits for whom", async () => {
		const { container } = await openChange();
		expect(screen.getByText("They cancel")).toBeVisible();
		expect(rows("What must be true").map((row) => row.textContent)).toEqual([
			"It shows a dateOpen itProven",
			"It shows a delayNot proven",
		]);
		expect(
			screen.getByRole("heading", {
				name: "Do you want to merge this? Waits for ada",
			}),
		).toBeVisible();
		expect(screen.getByText(/ada approved this goal/)).toHaveTextContent(
			/: Good$/,
		);
		expect(await findFact("Now")).toHaveTextContent("Waits for an answer");
		expect(await findFact("Proven")).toHaveTextContent("1 of 2");
		expect(await findFact("Known cost")).toHaveTextContent("$0.41");
		await expectNoAxeViolations(container);
	});

	it.each([
		[["started", "asked"], "BuildRunning, "],
		[["asked", "passed"], "BuildWaiting, "],
		[["passed"], "Nothing runs"],
	] as const)("says what runs now: %o", async (statuses, words) => {
		await openChange({
			decisions: [GOAL],
			runs: statuses.map((status, index) => ({
				...RUN,
				id: `${RUN.id.slice(0, -1)}${index}`,
				status,
			})),
		});
		expect(await findFact("Now")).toHaveTextContent(words);
	});

	it("says when an answer was about other words of the goal", async () => {
		const answer = (version: string, option: string, id: string): Decision => {
			if (GOAL.state.kind !== "answered") throw new Error("it is not answered");
			const answered = { ...GOAL.state.answer, option, reason: null };
			return {
				...GOAL,
				id,
				version,
				state: { ...GOAL.state, answer: answered },
			};
		};
		const first = answer("1", "no", RUN.id);
		const second = answer("2", "yes", GOAL.id);
		const merged = { ...first, id: MERGE.id, subject: MERGE.subject };
		const decisions = [first, second, merged];
		const { unmount } = await openChange({ decisions, goal: goalAt("2") });
		expect(answersToGoal()).toEqual([
			"ada approved this goal",
			"ada refused another version of this goal",
		]);
		unmount();
		await openChange({ decisions, goal: goalAt("3") });
		expect(answersToGoal()).toEqual([
			"ada approved another version of this goal",
			"ada refused another version of this goal",
		]);
	});

	it("names a question before the run that goes on", async () => {
		await openChange({
			decisions: [MERGE],
			runs: [{ ...RUN, status: "started" }],
		});
		expect(await findFact("Now")).toHaveTextContent(
			/Waits for an answer.*Build Running, .*See the code/,
		);
	});

	it("keeps the place of each fact while the change loads", async () => {
		const answer = heldResponse();
		server.use(handleGetIssueChange(() => answer.promise));
		openApp("/issues/7");
		expect(await findFact("Stage")).toHaveTextContent("Ship");
		const labels = ["Now", "Proven", "Known cost"];
		const facts = await Promise.all(labels.map((label) => findFact(label)));
		expect(facts.map((fact) => fact.textContent)).toEqual(labels);
		answer.resolve(Response.json(CHANGE));
		await waitFor(async () =>
			expect(await findFact("Proven")).toHaveTextContent("1 of 2"),
		);
	});

	it("shows the Markdown of what people and agents wrote", async () => {
		const user = userEvent.setup();
		await openChange({
			covers: [
				makeCover({
					text: "`shop date` shows a date",
					check: "Run `shop date`",
				}),
			],
			runs: [
				{
					...RUN,
					model_answered: "claude-opus-5-6",
					summary: {
						kind: "shown",
						can_be_quoted: true,
						text: "- **Command:** add `check`\n\n![x](https://a.test/x.png) <img src=x>",
					},
				},
			],
		});
		expect(rows("What must be true").map((row) => row.textContent)).toEqual([
			"shop date shows a dateRun shop dateNot proven",
		]);
		await user.click(
			await screen.findByRole("button", { name: /ended Build/ }),
		);
		expect((await screen.findByText("Command:")).tagName).toBe("STRONG");
		expect(screen.getByText("check").tagName).toBe("CODE");
		expect(screen.queryByRole("img", { name: "x" })).not.toBeInTheDocument();
		expect(screen.getByText(/<img src=x>/)).toBeVisible();
	});

	it("keeps the exact output of a run without a model", async () => {
		const user = userEvent.setup();
		const text = "It does not build.\n\n--> src/__init__.rs\n    ^^^^";
		await openChange({
			runs: [
				{
					...RUN,
					job: "check",
					summary: { kind: "shown", can_be_quoted: true, text },
				},
			],
		});
		await user.click(
			await screen.findByRole("button", { name: /ended Check/ }),
		);
		expect(screen.getByText(/__init__/).textContent).toBe(text);
	});

	it("says that the code does what was planned", async () => {
		await openChange();
		expect(
			screen.getByText("The code does exactly what was planned."),
		).toBeVisible();
		expect(await screen.findByText(/only the change is drawn/)).toBeVisible();
	});

	it("marks what the plan did not say and what the code left out", async () => {
		const library: MapDifference = {
			kind: "library_added",
			part: "delivery",
			library: "date-fns",
		};
		await openChange({
			proof: {
				code: [],
				map: [{ kind: "part_added", part: "delivery" }, library],
			},
		});
		expect(rows("What moved on the map").map((row) => row.textContent)).toEqual(
			[
				"deliveryNew part or system",
				"delivery: date-fnsNot in the planNew library",
				"checkout uses deliveryPlanned, but not in the codeNew link",
			],
		);
	});

	it("names the promise that changes", async () => {
		const promise = {
			kind: "promise_changed",
			promise: "starts-fast",
			text: "It starts in a second",
		} as const;
		await openChange({ planned_map: [promise], proof: null });
		expect(rows("What will move on the map")[0]).toHaveTextContent(
			"starts-fast: It starts in a second",
		);
	});

	it("shows the plan until the code is proven", async () => {
		await openChange({ proof: null });
		expect(
			screen.getByRole("heading", { name: "What will move on the map" }),
		).toBeVisible();
	});

	it("shows the map before the change", async () => {
		await openChange();
		const drawing = await screen.findByRole("region", {
			name: "Drawing of the map",
		});
		expect(drawing).toHaveTextContent("deliveryNew");
		await userEvent.click(screen.getByRole("button", { name: "Before" }));
		expect(drawing).not.toHaveTextContent("delivery");
	});

	it("shows the cost of a run whose summary is not told yet", async () => {
		await openChange({ runs: [{ ...RUN, summary: null }] });
		await userEvent.click(
			await screen.findByRole("button", { name: /ended Build/ }),
		);
		expect(screen.getByText("Cost")).toBeVisible();
		expect(screen.queryByText("What it said")).toBeNull();
	});

	it("shows what a run said and its model", async () => {
		await openChange({
			runs: [{ ...RUN, model_answered: "claude-sonnet-5-6" }],
		});
		await userEvent.click(
			await screen.findByRole("button", { name: /ended Build/ }),
		);
		expect(screen.getByText("Added the part delivery.")).toBeVisible();
		expect(screen.getByText("claude-sonnet-5-6")).toBeVisible();
	});

	it("does not open a run that has nothing to show", async () => {
		await openChange({
			runs: [{ ...RUN, job: "check", summary: null, cost_micro_usd: null }],
		});
		expect(await screen.findByText(/ended/)).toBeVisible();
		expect(screen.queryByRole("button", { name: /ended Build/ })).toBeNull();
	});

	it("says that nothing is planned yet", async () => {
		await openChange(NO_CHANGE);
		expect(screen.getAllByText("None")).toHaveLength(2);
	});

	it("keeps the rest of the page when the change fails", async () => {
		server.use(handleGetIssueChange(() => errorResponse("internal")));
		openApp("/issues/7");
		await screen.findByRole("heading", { name: "Show the date" });
		const retry = await screen.findByRole("button", { name: "Retry" });
		expect(await findFact("Stage")).toHaveTextContent("Ship");
		expect(await findFact("Proven")).toHaveTextContent("—");
		server.use(handleGetIssueChange({ body: CHANGE }));
		await userEvent.click(retry);
		expect(await screen.findByText("They cancel")).toBeVisible();
	});
});
