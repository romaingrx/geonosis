import { handleEndSession, handleGetSession } from "@geonosis/api/msw";
import { apiError, errorResponse } from "@geonosis/logic/testing";
import { MutationObserver, type QueryClient } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { setupApp } from "./app";

const { server, openApp } = setupApp();

const nobody = handleGetSession(() => errorResponse("not_signed_in"));
const wayToGitHub = async () =>
	(
		await screen.findByRole("link", { name: "Continue with GitHub" })
	).getAttribute("href");

const over = () => Promise.reject(apiError("not_signed_in"));
const read = (queryClient: QueryClient) =>
	queryClient.query({ queryKey: ["work"], queryFn: over }).catch(() => null);
const save = (queryClient: QueryClient) =>
	new MutationObserver(queryClient, { mutationFn: over })
		.mutate()
		.catch(() => null);

describe("the guards", () => {
	it("send who is not signed in to the sign-in page, and remember the page", async () => {
		server.use(nobody);
		openApp("/desk?tab=2");
		expect(await wayToGitHub()).toBe(
			"/api/session/github?return_to=%2Fdesk%3Ftab%3D2",
		);
	});

	it.each([
		["/sign-in?return_to=%2Fdesk%3Ftab%3D2", "/desk?tab=2"],
		["/sign-in", "/desk"],
	])("send who is signed in from %s to %s", async (from, to) => {
		const { router } = openApp(from);
		expect(await screen.findByText("Sign out ada")).toBeVisible();
		expect(router.state.location.href).toBe(to);
	});
});

describe("the end of a session", () => {
	it.each([
		["a read", read],
		["a save", save],
	])("opens the sign-in page after %s", async (_, request) => {
		const { queryClient } = openApp("/desk");
		await screen.findByText("Sign out ada");
		server.use(nobody);
		await request(queryClient);
		expect(await wayToGitHub()).toBe("/api/session/github?return_to=%2Fdesk");
	});

	it("opens the sign-in page once when many requests fail", async () => {
		const { router, queryClient } = openApp("/desk");
		await screen.findByText("Sign out ada");
		server.use(nobody);
		const navigate = vi.spyOn(router, "navigate");
		await Promise.all([read(queryClient), save(queryClient)]);
		await wayToGitHub();
		expect(navigate).toHaveBeenCalledOnce();
	});

	it("keeps the page to return to when a save fails after it opened", async () => {
		const { queryClient } = openApp("/desk");
		await screen.findByText("Sign out ada");
		server.use(nobody);
		await read(queryClient);
		const href = await wayToGitHub();
		await save(queryClient);
		expect(await wayToGitHub()).toBe(href);
	});
});

describe("sign-out", () => {
	it("ends the session and opens the sign-in page", async () => {
		const { router } = openApp("/desk");
		const button = await screen.findByText("Sign out ada");
		server.use(
			nobody,
			handleEndSession(() => new HttpResponse(null, { status: 204 })),
		);
		await userEvent.setup().click(button);
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/sign-in"),
		);
	});
});

it("names the app in a refusal", async () => {
	server.use(nobody);
	openApp("/sign-in?problem=no_access");
	expect(await screen.findByRole("alert")).toHaveTextContent(
		"This GitHub account has no access to Other.",
	);
});
