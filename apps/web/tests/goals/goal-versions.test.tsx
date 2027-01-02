import {
	handleGetGoal,
	handleListIssues,
	handleGetVersion,
	handleListVersions,
	handleSaveVersion,
} from "@geonosis/api/msw";
import type { Goal, GoalText } from "@geonosis/logic/goals";
import { errorResponse, makeGoal } from "@geonosis/logic/testing";
import { overlayStack } from "@geonosis/ui/overlay-layer";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { delay, HttpResponse } from "msw";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CONTENT_ID } from "../../src/components/content";
import { setupApp } from "../app";

const { server, openApp } = setupApp();

// The editor loads lazily. A cold import takes longer than a `findBy` wait.
beforeAll(() => import("@geonosis/ui/forms"));

const FIRST = makeGoal().text;
const SECOND: GoalText = {
	...FIRST,
	outcome: "Most constants are folded",
	horizon: "next",
	criteria: [
		{ id: "1", revision: 2, text: "It folds all sums", check: "Run fold_sums" },
		{ id: "3", revision: 2, text: "It warns", check: "Read the log" },
	],
};
const THIRD: GoalText = { ...SECOND, why: "Programs start **much** faster" };

const info = (number: number) => ({
	number,
	by: number === 1 ? "ada" : "grace",
	at: `2026-12-2${number}T10:00:00Z`,
});

/** A server that keeps the versions of goal 3, and holds what the page sent. */
function keepVersions(
	texts: GoalText[],
	goal: Partial<Goal> = {},
): { texts: GoalText[]; saveElsewhere: (text: GoalText) => void } {
	server.use(
		handleListIssues({ body: { items: [], next: null } }),
		handleGetGoal(() => {
			const text = texts.at(-1);
			if (text === undefined) return errorResponse("goal_not_found");
			return HttpResponse.json(makeGoal({ edit: texts.length, text, ...goal }));
		}),
		handleListVersions(() =>
			HttpResponse.json({
				items: texts.map((_, index) => info(index + 1)).toReversed(),
			}),
		),
		handleGetVersion(({ params }) => {
			const number = Number(params.number);
			const content = texts[number - 1];
			if (content === undefined) return errorResponse("document_not_found");
			return HttpResponse.json({
				info: info(number),
				content: { kind: "goal", content },
			});
		}),
		handleSaveVersion(async ({ request }) => {
			const { read, content } = await request.json();
			if (read !== texts.length) return errorResponse("outdated");
			if (content.kind === "goal") texts.push(content.content);
			return HttpResponse.json({ number: texts.length });
		}),
	);
	return { texts, saveElsewhere: (text) => void texts.push(text) };
}

const field = (name: string) => screen.findByRole("textbox", { name });
const save = (user: UserEvent) =>
	user.click(screen.getByRole("button", { name: /^Save goal/ }));
const marked = (role: "insertion" | "deletion") =>
	screen.queryAllByRole(role).map(({ textContent }) => textContent);
const openedHistory = async () =>
	within(await screen.findByRole("dialog", { name: "History of goal 3" }));
const NEEDS_YES = "This change needs a yes from ada.";

describe("the editor of a goal", () => {
	it("saves each field as one new version", async () => {
		const user = userEvent.setup();
		const { texts } = keepVersions([FIRST]);
		const { container } = openApp("/goals/3");
		await user.click(await screen.findByRole("button", { name: /^Edit goal/ }));
		const outcome = await field("Outcome");
		expect(outcome).toHaveFocus();
		await user.clear(outcome);
		await user.type(outcome, "Loops");
		const why = await field("Why");
		await user.clear(why);
		await user.type(why, "Clear");
		const promised = await field("Interface");
		await user.clear(promised);
		await user.type(promised, "fold");
		await user.click(screen.getByRole("combobox", { name: "Roadmap" }));
		await user.click(await screen.findByRole("option", { name: "Later" }));
		const second = screen.getByRole("group", { name: "Criterion 2" });
		await user.type(
			within(second).getByRole("textbox", { name: "What must be true" }),
			" too",
		);
		await expectNoAxeViolations(container);
		await save(user);
		expect(await screen.findByRole("heading", { name: "Loops" })).toBeVisible();
		expect(screen.getByText("Clear")).toBeVisible();
		expect(
			await screen.findByRole("link", { name: "Version 2" }),
		).toBeVisible();
		expect(texts).toEqual([
			FIRST,
			{
				outcome: "Loops",
				why: "Clear",
				interface: "fold",
				horizon: "later",
				criteria: [
					FIRST.criteria[0],
					{
						id: "2",
						revision: 2,
						text: "It keeps errors too",
						check: "Read a trace",
					},
				],
			},
		]);
	});

	it.each([
		["Programs start faster", "Why"],
		["poggle build --fold", "Interface"],
		["It folds sums", "What must be true"],
		["Run fold_sums", "How to check it"],
		["Constants are folded", "Outcome"],
	])("starts with a click on “%s”", async (text, name) => {
		const user = userEvent.setup();
		keepVersions([FIRST]);
		openApp("/goals/3");
		const main = within(await screen.findByRole("main"));
		// A line of text stands there until the Markdown has loaded.
		const selector = "[data-slot=markdown-view] *, [data-slot=edit-region]";
		await user.click(await main.findByText(text, { selector }));
		const [first] = await screen.findAllByRole("textbox", { name });
		await waitFor(() => expect(first).toHaveFocus());
	});

	it("says when the change needs a new yes", async () => {
		const user = userEvent.setup();
		keepVersions([FIRST]);
		openApp("/goals/3");
		await screen.findByRole("heading", { name: "Constants are folded" });
		await user.keyboard("e");
		await user.type(await field("Why"), " now");
		expect(screen.queryByText(NEEDS_YES)).not.toBeInTheDocument();
		await user.type(await field("Outcome"), " again");
		expect(await screen.findByText(NEEDS_YES)).toBeVisible();
	});

	it("keeps the words when somebody saved meanwhile, and shows what they changed", async () => {
		const user = userEvent.setup();
		const { texts, saveElsewhere } = keepVersions([FIRST]);
		openApp("/goals/3");
		await screen.findByRole("heading", { name: "Constants are folded" });
		await user.keyboard("e");
		const why = await field("Why");
		await user.clear(why);
		await user.type(why, "Mine");
		saveElsewhere(SECOND);
		await save(user);
		expect(await screen.findByText("grace saved version 2")).toBeVisible();
		expect(texts).toEqual([FIRST, SECOND]);
		expect(why).toHaveTextContent("Mine");
		expect(marked("insertion")).toContain("Most");
		await user.click(
			screen.getByRole("button", { name: "Continue with my words" }),
		);
		expect(screen.queryByText("grace saved version 2")).not.toBeInTheDocument();
		await save(user);
		expect(
			await screen.findByRole("link", { name: "Version 3" }),
		).toBeVisible();
		expect(screen.getByText("Mine")).toBeVisible();
		expect(texts).toHaveLength(3);
		expect(texts[2]).toMatchObject({
			why: "Mine",
			criteria: [
				{ id: "1", revision: 3, text: "It folds sums" },
				{ id: "2", revision: 3, text: "It keeps errors" },
			],
		});
	});

	it("keeps the words when nobody can say who saved meanwhile", async () => {
		const user = userEvent.setup();
		const { saveElsewhere } = keepVersions([FIRST]);
		const { queryClient } = openApp("/goals/3");
		await screen.findByRole("heading", { name: "Constants are folded" });
		await user.keyboard("e");
		await user.type(await field("Outcome"), " again");
		queryClient.removeQueries({ type: "inactive" });
		server.use(handleListVersions(() => errorResponse("internal")));
		saveElsewhere(SECOND);
		await save(user);
		expect(await screen.findByText("Version 2 is new")).toBeVisible();
		expect(await field("Outcome")).toHaveValue("Constants are folded again");
	});

	it("keeps the words when the server refuses them", async () => {
		const user = userEvent.setup();
		keepVersions([FIRST]);
		server.use(handleSaveVersion(() => errorResponse("invalid_request")));
		openApp("/goals/3");
		await screen.findByRole("heading", { name: "Constants are folded" });
		await user.keyboard("e");
		await user.type(await field("Outcome"), " again");
		await save(user);
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"The error invalid_request.",
		);
		expect(await field("Outcome")).toHaveValue("Constants are folded again");
	});

	it("asks before it drops words, and then shows the goal again", async () => {
		const user = userEvent.setup();
		keepVersions([FIRST]);
		openApp("/goals/3");
		await screen.findByRole("heading", { name: "Constants are folded" });
		await user.keyboard("e");
		await user.type(await field("Outcome"), " again");
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		await user.click(await screen.findByRole("button", { name: "Discard" }));
		expect(
			await screen.findByRole("heading", { name: "Constants are folded" }),
		).toBeVisible();
	});

	it("asks before an older version takes the place of the words", async () => {
		const user = userEvent.setup();
		keepVersions([FIRST, SECOND]);
		const { router } = openApp("/goals/3");
		await screen.findByRole("heading", { name: "Most constants are folded" });
		await user.keyboard("e");
		await user.type(await field("Outcome"), " again");
		void router.navigate({
			to: "/goals/$number",
			params: { number: 3 },
			search: { restore: 1 },
		});
		await user.click(
			await screen.findByRole("button", { name: "Keep editing" }),
		);
		expect(await field("Outcome")).toHaveValue(
			"Most constants are folded again",
		);
	});
});

describe("the versions of a goal", () => {
	it("are in a list with their number, author and time, from new to old", async () => {
		keepVersions([FIRST, SECOND, THIRD]);
		openApp("/goals/3");
		const list = await screen.findByRole("list", { name: "Versions" });
		const rows = within(list).getAllByRole("listitem");
		expect(rows.map(({ textContent }) => textContent)).toEqual([
			expect.stringMatching(/^Version 3.*grace/),
			expect.stringMatching(/^Version 2.*grace/),
			expect.stringMatching(/^Version 1.*ada/),
		]);
		expect(list.querySelector("time")).toHaveAttribute(
			"datetime",
			"2026-12-23T10:00:00.000Z",
		);
	});

	it("open in a window over the goal, which closes again", async () => {
		const user = userEvent.setup();
		keepVersions([FIRST, SECOND, THIRD]);
		const { router } = openApp("/goals/3");
		await user.click(await screen.findByRole("link", { name: "Version 1" }));
		const history = await openedHistory();
		expect(
			history.getByRole("heading", { name: "Constants are folded" }),
		).toBeVisible();
		expect(history.getByText("This is the first version.")).toBeVisible();
		await user.keyboard("e");
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
		expect(router.state.location.href).toBe("/goals/3");
		expect(
			screen.getByRole("heading", { name: "Most constants are folded" }),
		).toBeVisible();
	});

	it("give the focus to the page after an address opened the window", async () => {
		const user = userEvent.setup();
		keepVersions([FIRST, SECOND]);
		openApp("/goals/3/versions/2");
		await openedHistory();
		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(document.getElementById(CONTENT_ID)).toContainElement(
				document.activeElement as HTMLElement,
			),
		);
	});

	it("keep the words that somebody is writing behind the window", async () => {
		const user = userEvent.setup();
		keepVersions([FIRST, SECOND]);
		const { router } = openApp("/goals/3");
		await screen.findByRole("heading", { name: "Most constants are folded" });
		await user.keyboard("e");
		await user.type(await field("Outcome"), " again");
		await router.navigate({
			to: "/goals/$number/versions/$version",
			params: { number: 3, version: 1 },
		});
		await openedHistory();
		await user.keyboard("{Escape}");
		expect(await field("Outcome")).toHaveValue(
			"Most constants are folded again",
		);
	});

	it("say that one is not there, and lead back to the goal", async () => {
		const user = userEvent.setup();
		keepVersions([FIRST]);
		const { router } = openApp("/goals/3/versions/9");
		const problem = within(
			await screen.findByRole("dialog", { name: "History" }),
		);
		expect(
			problem.getByRole("heading", { name: "Page not found" }),
		).toBeVisible();
		await user.keyboard("{Escape}");
		await waitFor(() => expect(router.state.location.href).toBe("/goals/3"));
	});

	it("say in the window that one did not load", async () => {
		keepVersions([FIRST, SECOND]);
		server.use(handleGetVersion(() => errorResponse("internal")));
		openApp("/goals/3/versions/2");
		const problem = within(
			await screen.findByRole("dialog", { name: "History" }),
		);
		expect(problem.getByRole("button", { name: "Retry" })).toBeVisible();
	});

	it("leave the page behind the window where it was", async () => {
		const user = userEvent.setup();
		keepVersions([FIRST, SECOND]);
		openApp("/goals/3");
		const link = await screen.findByRole("link", { name: "Version 1" });
		const content = document.getElementById(CONTENT_ID);
		const scrolled = vi.spyOn(content ?? document.body, "scrollTo");
		await user.click(link);
		await openedHistory();
		expect(scrolled).not.toHaveBeenCalled();
	});

	it("come back as a new version", async () => {
		const user = userEvent.setup();
		const { texts } = keepVersions([FIRST, SECOND, THIRD]);
		const { router } = openApp("/goals/3/versions/1");
		await user.click(
			await screen.findByRole("button", { name: /^Restore this version/ }),
		);
		expect(await field("Outcome")).toHaveValue("Constants are folded");
		await save(user);
		expect(
			await screen.findByRole("heading", { name: "Constants are folded" }),
		).toBeVisible();
		expect(router.state.location.href).toBe("/goals/3");
		router.history.back();
		await openedHistory();
		expect(texts.slice(0, 3)).toEqual([FIRST, SECOND, THIRD]);
		expect(texts[3]).toEqual({
			...FIRST,
			criteria: FIRST.criteria.map((one) => ({ ...one, revision: 4 })),
		});
	});
});

describe("the changes of a version", () => {
	it("stand in the words and the criteria, next to what stayed", async () => {
		keepVersions([FIRST, SECOND, THIRD]);
		openApp("/goals/3/versions/3?since=1");
		const history = await openedHistory();
		expect(
			history.getByRole("switch", { name: "Changes since version 1" }),
		).toBeChecked();
		await waitFor(() =>
			expect(marked("insertion")).toEqual([
				"Most constants ",
				"much",
				" ",
				"Next",
				"all ",
				"It warns",
				"Read the log",
			]),
		);
		expect(marked("deletion")).toEqual([
			"Constants ",
			"Now",
			"It keeps errors",
			"Read a trace",
		]);
		const criteria = within(
			history.getByRole("list", { name: "Criteria of the goal" }),
		).getAllByRole("listitem");
		expect(criteria.map(({ textContent }) => textContent)).toEqual([
			"1It folds all sumsRun fold_sums",
			"2It warnsRead the logNew",
			"It keeps errorsRead a traceGone",
		]);
		await expectNoAxeViolations(document.body);
	});

	it("start from the version before it, and can be hidden", async () => {
		const user = userEvent.setup();
		keepVersions([FIRST, SECOND, THIRD]);
		openApp("/goals/3/versions/3");
		const history = await openedHistory();
		await waitFor(() => expect(marked("insertion")).toEqual(["much", " "]));
		expect(history.getByText("1 of 1")).toBeVisible();
		await user.click(
			history.getByRole("switch", { name: "Changes since version 2" }),
		);
		expect(marked("insertion")).toEqual([]);
		const other = history.getByRole("link", { name: "Version 2" });
		await user.click(other);
		expect(
			await screen.findByRole("switch", { name: "Changes since version 1" }),
		).not.toBeChecked();
		// The window stays, so the list keeps its place too.
		expect(other).toHaveFocus();
	});

	it("go from old to new, whichever version the address names first", async () => {
		keepVersions([FIRST, SECOND, THIRD]);
		const { router } = openApp("/goals/3/versions/1?since=3");
		const history = await openedHistory();
		expect(
			history.getByRole("switch", { name: "Changes since version 1" }),
		).toBeVisible();
		expect(router.state.location.href).toBe("/goals/3/versions/3?since=1");
	});

	it("say that a slow version loads, with the goal behind the window", async () => {
		keepVersions([FIRST, SECOND]);
		server.use(
			handleGetVersion(async () => {
				await delay("infinite");
				return errorResponse("internal");
			}),
		);
		openApp("/goals/3/versions/2");
		const loading = within(
			await screen.findByRole("dialog", { name: "History" }),
		);
		expect(loading.getByRole("status")).toHaveTextContent("Loading");
		expect(
			screen.getByText("Most constants are folded", {
				selector: "[data-slot=edit-region] *, [data-slot=edit-region]",
			}),
		).toBeInTheDocument();
	});

	it("dim the page once while the next version loads", async () => {
		const user = userEvent.setup();
		keepVersions([FIRST, SECOND, THIRD]);
		openApp("/goals/3/versions/3");
		const history = await openedHistory();
		server.use(
			handleGetVersion(async () => {
				await delay("infinite");
				return errorResponse("internal");
			}),
		);
		await user.click(history.getByRole("link", { name: "Version 2" }));
		await screen.findByRole("dialog", { name: "History" });
		await waitFor(() => expect(overlayStack.getState().layers).toHaveLength(1));
	});

	it("follow each other with J and K", async () => {
		const user = userEvent.setup();
		keepVersions([FIRST, SECOND]);
		openApp("/goals/3/versions/2");
		const history = await openedHistory();
		const position = await history.findByText(/^\d of \d$/);
		const first = position.textContent;
		await user.keyboard("j");
		expect(position).not.toHaveTextContent(first);
		await user.keyboard("k");
		expect(position).toHaveTextContent(first);
	});

	it("are none between equal versions", async () => {
		keepVersions([FIRST, FIRST]);
		openApp("/goals/3/versions/2");
		expect((await openedHistory()).getByText("No changes")).toBeVisible();
	});
});
