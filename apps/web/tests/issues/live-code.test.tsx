import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
	handleGetRunCode,
} from "@geonosis/api/msw";
import type { CodePiece } from "@geonosis/api/types";
import type { ChangedFile, Decision, Run } from "@geonosis/logic/issues";
import { errorResponse, makeIssue, makeRun } from "@geonosis/logic/testing";
import { giveElementsSize } from "@geonosis/ui/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { act, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { setupApp } from "../app";
import { findFact } from "./facts";
import { AT, file, merge, SHOP } from "./merge";
import { NO_CHANGE } from "./no-change";

const { server, openApp } = setupApp();

const RUN = makeRun();
const PAGE = `/issues/7/runs/${RUN.id}/code`;

const changed = (one: ChangedFile): CodePiece => ({
	kind: "changed",
	at: AT,
	repo: "ada/shop",
	file: one,
});
const restored = (path: string): CodePiece => ({
	kind: "restored",
	at: AT,
	repo: "ada/shop",
	path,
});

const show = (run: Run, ...decisions: Decision[]) =>
	server.use(
		handleGetIssueChange({ body: { ...NO_CHANGE, runs: [run], decisions } }),
	);
/** What core has. A test can add to it. */
function keep(pieces: CodePiece[], isCurrent = true) {
	server.use(
		handleGetRunCode(({ request }) => {
			const start = Number(new URL(request.url).searchParams.get("cursor"));
			return HttpResponse.json({
				items: pieces.slice(start),
				next: String(pieces.length),
				is_current: isCurrent,
			});
		}),
	);
	return pieces;
}
const fileNames = async () => {
	const list = await screen.findByRole("list", { name: "Changed files" });
	return within(list)
		.getAllByRole("button")
		.map((button) => button.textContent);
};

beforeEach(() => {
	show(RUN);
	server.use(
		handleGetIssue({ body: makeIssue({ title: "Show the date" }) }),
		handleGetIssueHistory({ body: { items: [], next: null } }),
	);
});

describe("the page with the code of a build at work", () => {
	it("shows a new change within 15 seconds", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		onTestFinished(() => void vi.useRealTimers());
		const pieces = keep([changed(file("date.ts", 1))]);
		const { container } = openApp(PAGE);
		expect(await fileNames()).toEqual(["date.ts+1"]);
		expect(screen.getByText("The agent is at work")).toBeVisible();
		await expectNoAxeViolations(container);

		pieces.push(changed(file("date.ts", 3)), changed(file("new.ts", 2)));
		await act(() => vi.advanceTimersByTimeAsync(15_000));
		expect(await fileNames()).toEqual(["date.ts+3", "new.ts+2"]);

		pieces.push(restored("date.ts"));
		await act(() => vi.advanceTimersByTimeAsync(15_000));
		expect(await fileNames()).toEqual(["new.ts+2"]);
	});

	it("says when the code may be older", async () => {
		keep([changed(file("date.ts", 1))], false);
		openApp(PAGE);
		expect(await screen.findByText("This may be out of date")).toBeVisible();
	});

	it("says when it cannot ask for newer code", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		onTestFinished(() => void vi.useRealTimers());
		keep([changed(file("date.ts", 1))]);
		openApp(PAGE);
		expect(await screen.findByText("The agent is at work")).toBeVisible();

		server.use(handleGetRunCode(() => errorResponse("internal")));
		await act(() => vi.advanceTimersByTimeAsync(30_000));
		expect(screen.getByText("This may be out of date")).toBeVisible();
		expect(await fileNames()).toEqual(["date.ts+1"]);
	});

	it("names a file without lines", async () => {
		giveElementsSize();
		keep([
			changed(file("logo.png", 0, { patch: null })),
			changed(file("huge.json", 9000, { patch: null })),
		]);
		openApp(PAGE);
		expect(await screen.findByText("No lines to show")).toBeVisible();
		expect(screen.getByText("Too large to show")).toBeVisible();
	});

	it.each([
		["started", true, "The agent has not changed a file yet"],
		["started", false, "No change is known"],
		["passed", true, "This run changed no file"],
		["broken", false, "No change is known"],
	] as const)(
		"says why there is no file: %s, current %s",
		async (status, isCurrent, reason) => {
			show({ ...RUN, status });
			keep([], isCurrent);
			openApp(PAGE);
			expect(
				await screen.findByRole("heading", { name: reason }),
			).toBeVisible();
		},
	);

	it("lets a person try again", async () => {
		server.use(handleGetRunCode(() => errorResponse("internal")));
		openApp(PAGE);
		expect(await screen.findByRole("alert")).toBeVisible();
	});

	it("does not exist for a run of another issue", async () => {
		show(makeRun({ id: "01a2c1ba-0000-7000-8000-0000000000b2" }));
		keep([]);
		openApp(PAGE);
		await waitFor(() =>
			expect(
				screen.queryByRole("heading", { name: "Show the date" }),
			).toBeNull(),
		);
		expect(await screen.findByText(/not found/i)).toBeVisible();
	});
});

describe("the page with the code of a build that ended", () => {
	const ended = { ...RUN, status: "passed" } as const;

	it("says that it is the last state", async () => {
		show(ended);
		keep([changed(file("date.ts", 1)), { kind: "end" }]);
		openApp(PAGE);
		expect(
			await screen.findByText("The run has ended, this is its last state"),
		).toBeVisible();
		expect(screen.queryByText(/may be missing/)).toBeNull();
		expect(screen.queryByRole("link", { name: /may land/ })).toBeNull();
	});

	it("stays the last state when a refresh fails", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		onTestFinished(() => void vi.useRealTimers());
		show(ended);
		keep([changed(file("date.ts", 1)), { kind: "end" }]);
		openApp(PAGE);
		await screen.findByText("The run has ended, this is its last state");

		server.use(handleGetRunCode(() => errorResponse("internal")));
		await act(async () => {
			await vi.advanceTimersByTimeAsync(60_000);
			window.dispatchEvent(new Event("visibilitychange"));
			await vi.advanceTimersByTimeAsync(30_000);
		});
		expect(
			screen.getByText("The run has ended, this is its last state"),
		).toBeVisible();
	});

	it("says when its end is missing", async () => {
		show(ended);
		keep([changed(file("date.ts", 1))], false);
		openApp(PAGE);
		expect(
			await screen.findByText(
				"The run has ended, its last changes may be missing",
			),
		).toBeVisible();
	});

	it("leads to the question about the merge", async () => {
		const question = merge(1, [SHOP]);
		show(ended, question);
		keep([changed(file("date.ts", 1)), { kind: "end" }]);
		openApp(PAGE);
		expect(
			await screen.findByRole("link", { name: "Answer if this code may land" }),
		).toHaveAttribute("href", `/issues/7/code/${question.id}`);
	});
});

it("is one click away from the issue while the agent builds", async () => {
	openApp("/issues/7");
	const now = await findFact("Now");
	expect(
		await within(now).findByRole("link", { name: "See the code" }),
	).toHaveAttribute("href", PAGE);
});
