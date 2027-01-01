import {
	handleGetIssue,
	handleGetIssueHistory,
	handleListIssues,
	handleGetIssueChange,
} from "@geonosis/api/msw";
import { heldResponse } from "@geonosis/api/testing";
import type { Issue } from "@geonosis/logic/issues";
import { errorResponse, makeIssue } from "@geonosis/logic/testing";
import { openCommandPalette } from "@geonosis/ui/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	onTestFinished,
	vi,
} from "vitest";
import { setupApp } from "../app";
import { NO_CHANGE } from "./no-change";

const { server, openApp } = setupApp();

function issue(number: number, fields: Partial<Issue> = {}): Issue {
	return makeIssue({ number, title: `Issue ${number}`, ...fields });
}

const ISSUES = [issue(3), issue(2, { state: "ship" }), issue(1)];

const row = (number: number) =>
	screen.findByRole("link", { name: new RegExp(`Issue ${number}`) });

const failedList = () => handleListIssues(() => errorResponse("internal"));

function startFakeClock() {
	vi.useFakeTimers({ shouldAdvanceTime: true });
	onTestFinished(() => void vi.useRealTimers());
}

afterEach(() => {
	vi.restoreAllMocks();
});

beforeEach(() => {
	server.use(handleGetIssueChange({ body: NO_CHANGE }));
	server.use(
		handleListIssues({ body: { items: ISSUES, next: null } }),
		handleGetIssueHistory({ body: { items: [], next: null } }),
		handleGetIssue(({ params }) =>
			HttpResponse.json(issue(Number(params.number))),
		),
	);
});

describe("the list of issues", () => {
	it("is the first page, with the issues in groups by state", async () => {
		const { container, router } = openApp("/");
		const build = await screen.findByRole("list", { name: "Build 2" });
		expect(
			within(build)
				.getAllByRole("link")
				.map((link) => link.getAttribute("href")),
		).toEqual(["/issues/3", "/issues/1"]);
		expect(
			within(screen.getByRole("list", { name: "Ship 1" })).getByRole("link"),
		).toHaveAttribute("href", "/issues/2");
		expect(router.state.location.pathname).toBe("/issues");
		expect(document.title).toBe("Issues · Geonosis");
		await expectNoAxeViolations(container);
	});

	it("says that there is no issue", async () => {
		server.use(handleListIssues({ body: { items: [], next: null } }));
		openApp("/issues");
		expect(await screen.findByText("No issues yet")).toBeVisible();
	});

	it("shows a new issue while it is open", async () => {
		startFakeClock();
		openApp("/issues");
		await row(3);
		server.use(
			handleListIssues({ body: { items: [issue(4), ...ISSUES], next: null } }),
		);
		await vi.advanceTimersByTimeAsync(5000);
		expect(await row(4)).toBeVisible();
	});

	it("loads again after a failure", async () => {
		server.use(failedList());
		openApp("/issues");
		const retry = await screen.findByRole("button", { name: "Retry" });
		server.use(handleListIssues({ body: { items: ISSUES, next: null } }));
		await userEvent.click(retry);
		expect(await row(3)).toBeVisible();
	});

	it("says for a while that the next page failed, then refreshes again", async () => {
		startFakeClock();
		server.use(
			handleListIssues({ body: { items: [issue(2)], next: "older" } }),
		);
		openApp("/issues");
		const more = await screen.findByRole("button", { name: "Load more" });
		server.use(failedList());
		await userEvent.click(more);
		await screen.findByRole("button", { name: "Retry" });
		server.use(
			handleListIssues({ body: { items: [issue(3)], next: "older" } }),
		);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
		await vi.advanceTimersByTimeAsync(50_000);
		expect(await row(3)).toBeVisible();
	});

	it("loads the next page, and keeps the issues when that fails", async () => {
		server.use(
			handleListIssues({ body: { items: [issue(2)], next: "older" } }),
		);
		openApp("/issues");
		const more = await screen.findByRole("button", { name: "Load more" });
		// The count of a state is not known before the last page.
		expect(screen.getByRole("list", { name: "Build" })).toBeVisible();

		server.use(failedList());
		await userEvent.click(more);
		const retry = await screen.findByRole("button", { name: "Retry" });
		expect(await row(2)).toBeVisible();

		const answer = heldResponse();
		server.use(handleListIssues(() => answer.promise));
		await userEvent.click(retry);
		expect(
			await screen.findByRole("button", { name: "Load more" }),
		).toHaveAttribute("aria-disabled", "true");
		answer.resolve(Response.json({ items: [issue(1)], next: null }));
		expect(await row(1)).toBeVisible();
		expect(screen.getByRole("list", { name: "Build 2" })).toBeVisible();
		expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
	});
});

describe("the keys", () => {
	it("move through the issues and open one", async () => {
		const user = userEvent.setup();
		const { router } = openApp("/issues");
		await row(3);
		await user.keyboard("j");
		expect(await row(3)).toHaveFocus();
		await user.keyboard("j{ArrowDown}");
		expect(await row(2)).toHaveFocus();
		await user.keyboard("k");
		expect(await row(1)).toHaveFocus();
		await user.keyboard("{ArrowUp}j{Enter}");
		expect(
			await screen.findByRole("heading", { name: "Issue 1" }),
		).toBeVisible();
		expect(router.state.location.pathname).toBe("/issues/1");
	});

	it("open the issue under the pointer", async () => {
		const user = userEvent.setup();
		openApp("/issues");
		await user.hover(await row(2));
		expect(await row(2)).not.toHaveFocus();
		await user.keyboard("{Enter}");
		expect(
			await screen.findByRole("heading", { name: "Issue 2" }),
		).toBeVisible();
	});

	it("do not open an issue in a closed group", async () => {
		const user = userEvent.setup();
		const { router } = openApp("/issues");
		await row(3);
		await user.keyboard("j");
		await user.click(screen.getByRole("button", { name: "Build 2" }));
		await user.click(screen.getByRole("main"));
		await user.keyboard("{Enter}");
		expect(router.state.location.pathname).toBe("/issues");
		await user.keyboard("j");
		expect(await row(2)).toHaveFocus();
	});

	it("of the list do nothing under the palette", async () => {
		const user = userEvent.setup();
		openApp("/issues");
		await row(3);
		await user.keyboard("j");
		const palette = await openCommandPalette(user);
		await user.keyboard("j");
		expect(within(palette).getByRole("combobox")).toHaveValue("j");
		await user.keyboard("{Escape}");
		await waitFor(() => expect(palette).not.toBeInTheDocument());
		await waitFor(async () => expect(await row(3)).toHaveFocus());
		await user.keyboard("j");
		expect(await row(1)).toHaveFocus();
	});

	it("go back from an issue to its row in the list", async () => {
		const user = userEvent.setup();
		const { router } = openApp("/issues");
		await row(3);
		await user.keyboard("jj{Enter}");
		await screen.findByRole("heading", { name: "Issue 1" });

		const search = screen.getByRole("button", { name: /Search/ });
		await user.click(search);
		const first = await screen.findByRole("dialog");
		await user.keyboard("{Escape}");
		await waitFor(() => expect(first).not.toBeInTheDocument());
		await waitFor(() => expect(search).toHaveFocus());
		act(() => search.blur());
		const palette = await openCommandPalette(user);
		await user.keyboard("{Escape}");
		await waitFor(() => expect(palette).not.toBeInTheDocument());
		expect(router.state.location.pathname).toBe("/issues/1");
		expect(document.body).toHaveFocus();

		await user.keyboard("{Escape}");
		await waitFor(async () => expect(await row(1)).toHaveFocus());
		await user.keyboard("j");
		expect(await row(2)).toHaveFocus();

		await user.keyboard("{Enter}");
		await screen.findByRole("heading", { name: "Issue 2" });
		await openCommandPalette(user);
		await user.keyboard("issues{Enter}");
		await waitFor(async () => expect(await row(2)).toHaveFocus());
	});

	it("scroll to the row after the page has scrolled to its top", async () => {
		const scrolls: string[] = [];
		vi.spyOn(window, "scrollTo").mockImplementation(() => {
			scrolls.push("top");
		});
		vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {
			scrolls.push("row");
		});
		const user = userEvent.setup();
		openApp("/issues");
		await row(3);
		await user.keyboard("j{Enter}");
		await screen.findByRole("heading", { name: "Issue 3" });
		scrolls.length = 0;
		await user.keyboard("{Escape}");
		await waitFor(() => expect(scrolls).toContain("top"));
		expect(scrolls.at(-1)).toBe("row");
	});

	it("leave the focus in the palette when the list appears under it", async () => {
		const user = userEvent.setup();
		const { queryClient } = openApp("/issues");
		await row(3);
		await user.keyboard("j{Enter}");
		await screen.findByRole("heading", { name: "Issue 3" });
		queryClient.clear();
		const answer = heldResponse();
		server.use(handleListIssues(() => answer.promise));
		await user.keyboard("{Escape}");
		const palette = await openCommandPalette(user);
		answer.resolve(Response.json({ items: ISSUES, next: null }));
		await screen.findByRole("link", { name: /Issue 3/, hidden: true });
		expect(within(palette).getByRole("combobox")).toHaveFocus();
	});

	it("go from an issue to the list, also through the palette", async () => {
		const user = userEvent.setup();
		const { router } = openApp("/issues/7");
		await screen.findByRole("heading", { name: "Issue 7" });
		await user.keyboard("gi");
		await row(3);

		await router.navigate({ to: "/issues/$number", params: { number: 7 } });
		await user.click(await screen.findByRole("button", { name: "Search" }));
		await user.type(await screen.findByRole("combobox"), "issues{Enter}");
		await waitFor(() => expect(router.state.location.pathname).toBe("/issues"));
	});

	it("are listed for the page that is open", async () => {
		const user = userEvent.setup();
		openApp("/issues");
		await row(3);
		await user.keyboard("{Shift>}?{/Shift}");
		const sheet = await screen.findByRole("dialog", {
			name: "Keyboard shortcuts",
		});
		expect(within(sheet).getByText("Next row")).toBeVisible();
	});

	it("of the rows are not listed when there is no issue", async () => {
		server.use(handleListIssues({ body: { items: [], next: null } }));
		const user = userEvent.setup();
		openApp("/issues");
		await screen.findByText("No issues yet");
		await user.keyboard("{Shift>}?{/Shift}");
		const sheet = await screen.findByRole("dialog", {
			name: "Keyboard shortcuts",
		});
		expect(within(sheet).getByText("Issues")).toBeVisible();
		expect(within(sheet).queryByText("Next row")).toBeNull();
	});
});
