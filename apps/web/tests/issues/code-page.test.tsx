import {
	handleAnswerDecision,
	handleEndSession,
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueCode,
	handleGetIssueHistory,
	handleGetSession,
} from "@geonosis/api/msw";
import {
	type Decision,
	issueChangeQueryOptions,
	type PartCode,
} from "@geonosis/logic/issues";
import {
	errorResponse,
	makeComment,
	makeIssue,
	makeSession,
} from "@geonosis/logic/testing";
import { giveElementsSize } from "@geonosis/ui/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { noop } from "@tanstack/react-query";
import { createBrowserHistory } from "@tanstack/react-router";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { usePreferences } from "../../src/features/preferences/store";
import { setupApp } from "../app";
import { reloadStore } from "../reload-store";
import {
	A,
	answered,
	B,
	C,
	changedCode,
	DOCS,
	file,
	merge,
	part,
	SHOP,
} from "./merge";
import { NO_CHANGE } from "./no-change";

const { server, openApp } = setupApp();

const FIRST = { ...SHOP, title: "Parse the date" };
const QUESTION = merge(1, [FIRST, DOCS]);
const PARTS = [
	part(FIRST, [file("src/date.ts", 2), file("src/day.ts", 1)]),
	part(DOCS, [file("readme.md", 4)]),
];

const pageOf = ({ id }: Decision) => `/issues/7/code/${id}`;
const show = (...decisions: Decision[]) =>
	server.use(handleGetIssueChange({ body: { ...NO_CHANGE, decisions } }));
const give = (...parts: PartCode[]) =>
	server.use(handleGetIssueCode({ body: changedCode(...parts) }));
const openAnswer = async () =>
	userEvent.click(await screen.findByRole("button", { name: "Answer" }));
const typeReason = async () => {
	await userEvent.click(screen.getByRole("button", { name: "No" }));
	await userEvent.type(
		await screen.findByRole("textbox", { name: "Reason" }),
		"Wrong day",
	);
};
/** With the real address bar, which a closed tab needs. */
const openInTab = (path: string) => {
	window.history.replaceState(null, "", path);
	const history = createBrowserHistory();
	onTestFinished(() => {
		history.destroy();
		window.history.replaceState(null, "", "/");
	});
	return openApp(path, { history });
};
const isCloseStopped = () =>
	!window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
const findFiles = () => screen.findByRole("list", { name: "Changed files" });

beforeEach(() => {
	show(QUESTION);
	give(...PARTS);
	server.use(
		handleGetIssue({ body: makeIssue({ title: "Show the date" }) }),
		handleGetIssueHistory({ body: { items: [], next: null } }),
	);
});

describe("the page with the code of a merge", () => {
	it("lists the files of the first part, with a link to the issue", async () => {
		const { container } = openApp(pageOf(QUESTION));
		const files = await findFiles();
		expect(
			within(files)
				.getAllByRole("button")
				.map((button) => button.textContent),
		).toEqual(["date.ts+2", "day.ts+1"]);
		expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
			"Parse the date",
		);
		expect(screen.getByRole("link", { name: "#7" })).toHaveAttribute(
			"href",
			"/issues/7",
		);
		expect(
			screen.getByRole("link", { name: /^Open on GitHub/ }),
		).toHaveAttribute(
			"href",
			`https://github.com/ada/shop/compare/${A}...${B}`,
		);
		await expectNoAxeViolations(container);
	});

	it("goes to another part, and to the first for a part that is not there", async () => {
		const { router } = openApp(`${pageOf(QUESTION)}?part=9`);
		const parts = await screen.findByRole("navigation", { name: "Parts" });
		expect(
			within(parts).getByRole("link", { current: "page" }),
		).toHaveTextContent("Parse the date");
		await userEvent.click(
			within(parts).getByRole("link", { name: /ada\/docs/ }),
		);
		expect(
			await screen.findByRole("button", { name: /^readme\.md/ }),
		).toBeVisible();
		expect(router.state.location.search).toEqual({ part: 2 });
	});

	it("keeps the chosen layout", async () => {
		const first = openApp(pageOf(QUESTION));
		await userEvent.click(
			await screen.findByRole("button", { name: "Two columns" }),
		);
		first.unmount();
		await reloadStore(usePreferences);
		openApp(pageOf(QUESTION));
		expect(
			await screen.findByRole("button", { name: "Two columns" }),
		).toBePressed();
	});

	it("names what it can not show, with a link to GitHub", async () => {
		giveElementsSize();
		give(
			part(
				FIRST,
				[
					file("logo.png", 0, { patch: null }),
					file("huge.json", 9000, { patch: null }),
				],
				false,
			),
		);
		openApp(pageOf(QUESTION));
		const notice = await screen.findByText(
			/^This change is too large to show here/,
		);
		expect(notice.closest("output")).toHaveTextContent(
			"Some files are missing. Open on GitHub",
		);
		const binary = await screen.findByText(/^No lines to show/);
		expect(binary.parentElement).toHaveTextContent("Open on GitHub");
		const large = screen.getByText(/^Too large to show/);
		expect(large.parentElement).toHaveTextContent("Open on GitHub");
	});

	it("offers another try when GitHub does not answer", async () => {
		server.use(handleGetIssueCode(() => errorResponse("code_host_failed")));
		openApp(pageOf(QUESTION));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"GitHub did not answer.",
		);
		expect(
			screen.queryByRole("button", { name: "Answer" }),
		).not.toBeInTheDocument();
		give(...PARTS);
		await userEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(await findFiles()).toBeVisible();
	});

	it("says when the questions did not load", async () => {
		server.use(handleGetIssueChange(() => errorResponse("internal")));
		openApp(pageOf(QUESTION));
		expect(await findFiles()).toBeVisible();
		await screen.findByRole("alert");
		show(QUESTION);
		await userEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(await screen.findByRole("button", { name: "Answer" })).toBeVisible();
	});

	it("says that a wrong address has no page", async () => {
		openApp("/issues/7/code/nonsense");
		expect(
			await screen.findByRole("heading", { name: "Page not found" }),
		).toBeVisible();
	});

	it("says that an unknown issue does not exist", async () => {
		server.use(
			handleGetIssue(() => errorResponse("issue_not_found")),
			handleGetIssueCode(() => errorResponse("issue_not_found")),
			handleGetIssueChange(() => errorResponse("issue_not_found")),
		);
		openApp(pageOf(QUESTION));
		expect(
			await screen.findByRole("heading", { name: /not found|does not exist/i }),
		).toBeVisible();
	});

	it("goes back to the issue with Escape", async () => {
		const { router } = openApp(pageOf(QUESTION));
		await findFiles();
		await userEvent.keyboard("{Escape}");
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/issues/7"),
		);
	});
});

describe("an answer on the page with the code", () => {
	it("sends a yes for the version of this code", async () => {
		const sent = vi.fn();
		server.use(
			handleAnswerDecision(async ({ params, request }) => {
				sent(params.id, await request.json());
				show(answered(QUESTION, null));
				return new HttpResponse(null, { status: 204 });
			}),
		);
		openApp(pageOf(QUESTION));
		await openAnswer();
		await userEvent.click(screen.getByRole("button", { name: "Yes" }));
		expect(await screen.findByText("ada answered Yes")).toBeVisible();
		expect(sent).toHaveBeenCalledExactlyOnceWith(QUESTION.id, {
			version: QUESTION.version,
			option: "yes",
			reason: null,
		});
	});

	it("counts the open comments only", async () => {
		server.use(
			handleGetIssueChange({
				body: {
					...NO_CHANGE,
					decisions: [QUESTION],
					comments: [
						makeComment({ id: crypto.randomUUID() }),
						makeComment({
							id: crypto.randomUUID(),
							resolved: { by: "ada", at: "2026-12-31T10:00:00Z" },
						}),
					],
				},
			}),
		);
		openApp(pageOf(QUESTION));
		await openAnswer();
		expect(await screen.findByText("1 open comment")).toBeVisible();
	});

	it("asks for the reason of a no, and keeps it on the issue page", async () => {
		const sent = vi.fn();
		server.use(
			handleAnswerDecision(() => {
				sent();
				return new HttpResponse(null, { status: 204 });
			}),
		);
		openApp(pageOf(QUESTION));
		await openAnswer();
		await typeReason();
		expect(sent).not.toHaveBeenCalled();
		await userEvent.click(screen.getByRole("link", { name: "#7" }));
		await screen.findByRole("heading", { name: "Show the date" });
		expect(await screen.findByRole("textbox", { name: "Reason" })).toHaveValue(
			"Wrong day",
		);
	});

	it("asks before a closed tab loses a reason", async () => {
		openInTab(pageOf(QUESTION));
		await openAnswer();
		expect(isCloseStopped()).toBe(false);
		await typeReason();
		expect(isCloseStopped()).toBe(true);
	});

	it("asks also while the answer is on its way", async () => {
		let save: () => void = noop;
		server.use(
			handleAnswerDecision(async () => {
				await new Promise<void>((resolve) => {
					save = resolve;
				});
				return new HttpResponse(null, { status: 204 });
			}),
		);
		openInTab(pageOf(QUESTION));
		await openAnswer();
		await typeReason();
		await userEvent.click(screen.getByRole("button", { name: "No" }));
		await waitFor(() =>
			expect(screen.getByRole("textbox", { name: "Reason" })).toHaveAttribute(
				"readonly",
			),
		);
		expect(isCloseStopped()).toBe(true);
		save();
		await waitFor(() => expect(isCloseStopped()).toBe(false));
	});

	it("keeps no reason for the next person after Sign out", async () => {
		server.use(
			handleEndSession(() => {
				server.use(handleGetSession(() => errorResponse("not_signed_in")));
				return new HttpResponse(null, { status: 204 });
			}),
		);
		const { router } = openInTab(pageOf(QUESTION));
		await openAnswer();
		await typeReason();
		await userEvent.keyboard("{Escape}");
		await userEvent.click(screen.getByRole("button", { name: /ada/ }));
		await userEvent.click(
			await screen.findByRole("menuitem", { name: "Sign out" }),
		);
		await waitFor(() => expect(isCloseStopped()).toBe(false));
		server.use(handleGetSession({ body: makeSession({ login: "bob" }) }));
		await router.navigate({ to: pageOf(QUESTION) });
		await openAnswer();
		await userEvent.click(screen.getByRole("button", { name: "No" }));
		expect(await screen.findByRole("textbox", { name: "Reason" })).toHaveValue(
			"",
		);
	});

	it("takes none for code that changed, and links to the new one", async () => {
		const { router, queryClient } = openApp(pageOf(QUESTION));
		await openAnswer();
		await typeReason();
		const next = merge(2, [{ ...SHOP, head: C }]);
		show(next);
		await queryClient.invalidateQueries(
			issueChangeQueryOptions(router.options.context.client, 7),
		);
		expect(
			await screen.findByText("This code changed meanwhile."),
		).toBeVisible();
		expect(
			screen.queryByRole("button", { name: "Yes" }),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Open the question that waits now" }),
		).toHaveAttribute("href", pageOf(next));
		expect(screen.getByText("Wrong day")).toBeVisible();
	});

	it("still says that it failed after a person closed it", async () => {
		server.use(
			handleAnswerDecision(async () => {
				await waitFor(() => {
					expect(
						screen.queryByRole("button", { name: "Yes" }),
					).not.toBeInTheDocument();
				});
				return errorResponse("internal");
			}),
		);
		openApp(pageOf(QUESTION));
		await openAnswer();
		await userEvent.click(screen.getByRole("button", { name: "Yes" }));
		await userEvent.keyboard("{Escape}");
		await openAnswer();
		expect(await screen.findByRole("alert")).toBeVisible();
	});

	it("belongs to the question that waits, when another person is asked", async () => {
		const next = merge(2, [FIRST, DOCS]);
		show(next);
		openApp(pageOf(QUESTION));
		expect(
			await screen.findByText("This question needs no answer any more."),
		).toBeVisible();
		expect(
			screen.getByRole("link", { name: "Open the question that waits now" }),
		).toHaveAttribute("href", pageOf(next));
	});

	it("is shown afterwards, also when the issue is closed", async () => {
		show(answered(QUESTION, null));
		server.use(handleGetIssue({ body: makeIssue({ state: "closed" }) }));
		openApp(pageOf(QUESTION));
		expect(await screen.findByText("ada answered Yes")).toBeVisible();
		expect(await findFiles()).toBeVisible();
		expect(
			screen.queryByText("This code changed meanwhile."),
		).not.toBeInTheDocument();
	});
});
