import { operations } from "@geonosis/api/contract";
import { handleGetIssue, handleListIssues } from "@geonosis/api/msw";
import { setupMswServer } from "@geonosis/api/testing/node";
import type { Issue } from "@geonosis/logic/issues";
import { openCommandPalette } from "@geonosis/ui/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { openApp } from "../open-app";

const server = setupMswServer({ operations });

function issue(number: number, fields: Partial<Issue> = {}): Issue {
	return {
		number,
		product: "poggle",
		title: `Issue ${number}`,
		state: "build",
		owner: "ada",
		goal: null,
		...fields,
	};
}

/** In the order of the server. The page shows 3 and 1 first, then 2. */
const ISSUES = [issue(3), issue(2, { state: "ship" }), issue(1)];

const row = (number: number) =>
	screen.findByRole("link", { name: new RegExp(`Issue ${number}`) });

const serverFailure = () =>
	HttpResponse.json(
		{ code: "internal", message: "the server failed" },
		{ status: 500 },
	);

beforeEach(() => {
	server.use(
		handleListIssues({ body: { items: ISSUES, next: null } }),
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

	it("loads again after a failure", async () => {
		server.use(handleListIssues(serverFailure));
		openApp("/issues");
		const retry = await screen.findByRole("button", { name: "Retry" });
		server.use(handleListIssues({ body: { items: ISSUES, next: null } }));
		await userEvent.click(retry);
		expect(await row(3)).toBeVisible();
	});

	it("loads the next page, and keeps the issues when that fails", async () => {
		const pages = handleListIssues(({ request }) =>
			new URL(request.url).searchParams.get("cursor") === "older"
				? HttpResponse.json({ items: [issue(1)], next: null })
				: HttpResponse.json({ items: [issue(2)], next: "older" }),
		);
		server.use(pages);
		openApp("/issues");
		const more = await screen.findByRole("button", { name: "Load more" });
		// The count of a state is not known before the last page.
		expect(screen.getByRole("list", { name: "Build" })).toBeVisible();

		server.use(handleListIssues(serverFailure));
		await userEvent.click(more);
		const retry = await screen.findByRole("button", { name: "Retry" });
		expect(await row(2)).toBeVisible();

		server.use(pages);
		await userEvent.click(retry);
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
		expect(document.body).toHaveFocus();
		await user.keyboard("{Enter}");
		expect(
			await screen.findByRole("heading", { name: "Issue 2" }),
		).toBeVisible();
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
		// The key typed in the palette did not move the highlight.
		await user.keyboard("j");
		expect(await row(1)).toHaveFocus();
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
});
