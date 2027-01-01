import {
	handleEndSession,
	handleGetSession,
	handleListIssues,
	handleListMaps,
	handleListOpenDecisions,
} from "@geonosis/api/msw";
import { errorResponse, makeSession } from "@geonosis/logic/testing";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { setupApp } from "../app";

const { server, openApp } = setupApp();

const nobody = handleGetSession(() => errorResponse("not_signed_in"));
const wayToGitHub = async () =>
	(
		await screen.findByRole("link", { name: "Continue with GitHub" })
	).getAttribute("href");

beforeEach(() => {
	server.use(
		handleListIssues({ body: { items: [], next: null } }),
		handleListMaps({ body: { items: [], next: null } }),
	);
});

describe("the sign-in page", () => {
	it("opens in place of a page when nobody is signed in, and remembers that page", async () => {
		server.use(nobody);
		const { router } = openApp("/map?product=poggle");
		expect(await wayToGitHub()).toBe(
			"/api/session/github?return_to=%2Fmap%3Fproduct%3Dpoggle",
		);
		expect(router.state.location.pathname).toBe("/sign-in");
		expect(screen.getByRole("heading", { name: "Sign in" })).toBeVisible();
		expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("opens in place of an address where nothing is", async () => {
		server.use(nobody);
		openApp("/nothing");
		expect(await wayToGitHub()).toContain("%2Fnothing");
	});

	it.each([
		["no_access", "This GitHub account has no access to Geonosis."],
		["cancelled", "You cancelled the sign-in on GitHub."],
		[
			"expired",
			"This sign-in took too long or began in another browser. Try again.",
		],
		[
			"github_failed",
			"GitHub did not confirm who you are. Try again in a moment.",
		],
	])("says what went wrong: %s", async (problem, text) => {
		server.use(nobody);
		openApp(`/sign-in?problem=${problem}&return_to=%2Fmap`);
		expect(await screen.findByRole("alert")).toHaveTextContent(text);
		expect(await wayToGitHub()).toBe("/api/session/github?return_to=%2Fmap");
	});

	it("lets a person who is signed in go on to their page", async () => {
		const { router } = openApp("/sign-in?return_to=%2Fmap%3Fpart%3Dcore");
		await waitFor(() => expect(router.state.location.pathname).toBe("/map"));
		expect(router.state.location.search).toEqual({ part: "core" });
	});

	it.each([
		"https://evil.example",
		"//evil.example",
		String.raw`/\evil.example`,
		"evil",
	])("never goes on to %s", async (address) => {
		const { router } = openApp(
			`/sign-in?return_to=${encodeURIComponent(address)}`,
		);
		await waitFor(() => expect(router.state.location.pathname).toBe("/issues"));
	});

	it("does not call a silent server a missing sign-in", async () => {
		let works = false;
		server.use(
			handleGetSession(() =>
				works ? HttpResponse.json(makeSession()) : HttpResponse.error(),
			),
		);
		const { router } = openApp("/map");
		const retry = await screen.findByRole("button", { name: "Retry" });
		expect(router.state.location.pathname).toBe("/map");
		works = true;
		await userEvent.setup().click(retry);
		expect(
			await screen.findByRole("navigation", { name: "Pages" }),
		).toBeVisible();
	});
});

describe("the session of a person", () => {
	it("opens the sign-in page when it ends while a page is open", async () => {
		const { router, queryClient } = openApp("/map");
		await screen.findByRole("navigation", { name: "Pages" });
		server.use(
			nobody,
			handleListMaps(() => errorResponse("not_signed_in")),
		);
		await queryClient.invalidateQueries();
		expect(await wayToGitHub()).toBe("/api/session/github?return_to=%2Fmap");
		expect(router.state.location.pathname).toBe("/sign-in");
	});

	it("asks before it leaves words that are not saved", async () => {
		const user = userEvent.setup();
		const { router, queryClient } = openApp("/goals/new");
		await user.type(
			await screen.findByRole("textbox", { name: "Outcome" }),
			"Constants are folded",
		);
		server.use(
			nobody,
			handleListMaps(() => errorResponse("not_signed_in")),
			handleListOpenDecisions(() => errorResponse("not_signed_in")),
		);
		await queryClient.invalidateQueries();
		await user.click(
			await screen.findByRole("button", { name: "Keep editing" }),
		);
		await queryClient.invalidateQueries();
		expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
		expect(screen.getByRole("textbox", { name: "Outcome" })).toHaveValue(
			"Constants are folded",
		);
		expect(router.state.location.pathname).toBe("/goals/new");
	});

	it.each([204, 401])("ends with Sign out, also after a %i", async (status) => {
		const user = userEvent.setup();
		let ended = false;
		server.use(
			handleGetSession(() =>
				ended
					? errorResponse("not_signed_in")
					: HttpResponse.json(makeSession()),
			),
			handleEndSession(() => {
				ended = true;
				return status === 204
					? new HttpResponse(null, { status })
					: errorResponse("not_signed_in");
			}),
		);
		const { queryClient } = openApp("/map");
		await user.click(await screen.findByRole("button", { name: /ada/ }));
		await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));
		expect(await wayToGitHub()).toBe("/api/session/github?return_to=%2F");
		expect(
			queryClient
				.getQueryCache()
				.getAll()
				.filter(({ state }) => state.data !== undefined),
		).toEqual([]);
	});

	it("goes on when Sign out fails, and says so", async () => {
		const user = userEvent.setup();
		server.use(handleEndSession(() => errorResponse("internal")));
		const { router } = openApp("/map");
		await user.click(await screen.findByRole("button", { name: /ada/ }));
		await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));
		expect(
			await screen.findByText(/We hit an unexpected problem/),
		).toBeVisible();
		expect(router.state.location.pathname).toBe("/map");
	});

	it("shows no account where nobody has to sign in", async () => {
		server.use(handleGetSession({ body: makeSession({ way: "nothing" }) }));
		openApp("/map");
		await screen.findByRole("navigation", { name: "Pages" });
		expect(
			screen.queryByRole("button", { name: /ada/ }),
		).not.toBeInTheDocument();
	});
});
