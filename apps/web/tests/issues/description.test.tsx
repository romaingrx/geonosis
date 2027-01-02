import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
	handleGetVersion,
	handleListIssues,
	handleListVersions,
	handleSaveVersion,
} from "@geonosis/api/msw";
import { issueKeys, type Run } from "@geonosis/logic/issues";
import {
	errorResponse,
	makeDescription,
	makeIssue,
} from "@geonosis/logic/testing";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { setupApp } from "../app";
import { NO_CHANGE } from "./no-change";

const { server, openApp } = setupApp();

interface Saved {
	text: string;
	by: string;
	at: string;
}

const PAGE = "/issues/7";
/** The server never takes this text. */
const REFUSED = "Refused";

const at = (minute: number) => `2026-12-29T10:${minute}:00Z`;

/** A server that keeps the versions of the description of issue 7. */
function keepDescription(texts: string[]) {
	const versions: Saved[] = texts.map((text, index) => ({
		text,
		by: "ada",
		at: at(10 + index),
	}));
	const push = (text: string, by: string) =>
		versions.push({ text, by, at: at(10 + versions.length) });
	const info = (number: number) => {
		const { by = "", at: time = "" } = versions[number - 1] ?? {};
		return { number, by, at: time };
	};
	server.use(
		handleGetIssue({ body: makeIssue() }),
		handleGetIssueHistory({ body: { items: [], next: null } }),
		handleListIssues({ body: { items: [], next: null } }),
		handleGetIssueChange(() =>
			HttpResponse.json({
				...NO_CHANGE,
				description: makeDescription({
					number: versions.length,
					text: versions.at(-1)?.text,
				}),
			}),
		),
		handleListVersions(() =>
			HttpResponse.json({
				items: versions.map((_, index) => info(index + 1)).toReversed(),
			}),
		),
		handleGetVersion(({ params }) => {
			const number = Number(params.number);
			const text = versions[number - 1]?.text;
			if (text === undefined) return errorResponse("document_not_found");
			return HttpResponse.json({
				info: info(number),
				content: { kind: "description", content: { text } },
			});
		}),
		handleSaveVersion(async ({ request }) => {
			const { read, content } = await request.json();
			if (content.kind !== "description" || content.content.text === REFUSED)
				return errorResponse("invalid_request");
			if (read !== versions.length) return errorResponse("outdated");
			push(content.content.text, "ada");
			return HttpResponse.json({ number: versions.length });
		}),
	);
	return {
		saved: () => versions.map(({ text }) => text),
		saveElsewhere: (text: string) => void push(text, "bob"),
	};
}

const box = () => screen.findByRole("textbox", { name: "Description" });
const region = () => screen.findByRole("region", { name: "Description" });
const done = () =>
	userEvent.click(screen.getByRole("button", { name: "Done" }));

/** Replaces the whole text. The test browser does not put the caret at its end. */
async function write(text: string) {
	await userEvent.clear(await box());
	await userEvent.type(await box(), text);
}

async function startToWrite(text: string) {
	await userEvent.click(
		await screen.findByRole("button", { name: /^Edit description/ }),
	);
	await write(text);
}

it("saves what a person writes when they pause, without a button", async () => {
	const { saved } = keepDescription([""]);
	const { unmount } = openApp(PAGE);
	await userEvent.click(
		await screen.findByRole("button", { name: "Add a description" }),
	);
	await write("Fold sums");
	expect(screen.getByText("Unsaved changes")).toBeVisible();
	expect(await screen.findByText("Saved", {}, { timeout: 4000 })).toBeVisible();
	expect(saved()).toEqual(["", "Fold sums"]);
	await write("Fold sums too");
	await done();
	expect(document.activeElement).toHaveTextContent("Fold sums too");
	await waitFor(() =>
		expect(saved()).toEqual(["", "Fold sums", "Fold sums too"]),
	);
	expect(await screen.findByText("Saved")).toBeVisible();
	unmount();
	openApp(PAGE);
	expect(await region()).toHaveTextContent("Fold sums too");
});

it("opens with a click on the text or a key, and ends with Escape", async () => {
	keepDescription(["", "Fold sums"]);
	const { router } = openApp(PAGE);
	await userEvent.click(await screen.findByText("Fold sums"));
	expect(await box()).toBeVisible();
	await done();
	expect(screen.queryByRole("textbox")).toBeNull();
	await userEvent.keyboard("e");
	const text = await box();
	await waitFor(() => expect(text).toHaveFocus());
	await userEvent.tab();
	await userEvent.keyboard("{Escape}");
	await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
	expect(document.activeElement).toHaveTextContent("Fold sums");
	expect(router.state.location.pathname).toBe(PAGE);
});

it("says that a save failed, and tries again on its own", async () => {
	const { saved } = keepDescription([""]);
	openApp(PAGE);
	server.use(handleSaveVersion(() => HttpResponse.error(), { once: true }));
	await startToWrite("Fold sums");
	await done();
	expect(await screen.findByText("Not saved")).toBeVisible();
	expect(await region()).toHaveTextContent("Fold sums");
	await waitFor(() => expect(saved()).toEqual(["", "Fold sums"]), {
		timeout: 3000,
	});
	await waitFor(() => expect(screen.queryByText("Not saved")).toBeNull());
});

it("counts words as saved when only the answer got lost", async () => {
	const { saved, saveElsewhere } = keepDescription([""]);
	openApp(PAGE);
	server.use(
		handleSaveVersion(
			() => {
				saveElsewhere("Fold sums");
				return HttpResponse.error();
			},
			{ once: true },
		),
	);
	await startToWrite("Fold sums");
	await done();
	expect(await screen.findByText("Saved")).toBeVisible();
	expect(screen.queryByRole("alert")).toBeNull();
	expect(saved()).toEqual(["", "Fold sums"]);
	// The server has the words, so going back to the ones before is a change.
	await userEvent.click(
		screen.getByRole("button", { name: /^Edit description/ }),
	);
	await userEvent.clear(await box());
	await done();
	await waitFor(() => expect(saved()).toEqual(["", "Fold sums", ""]));
});

it("saves the words after the ones whose answer got lost", async () => {
	const { saved, saveElsewhere } = keepDescription(["", "Fold sums"]);
	openApp(PAGE);
	const answer = new EventTarget();
	server.use(
		handleSaveVersion(
			async () => {
				saveElsewhere("Fold both");
				await new Promise((resolve) => {
					answer.addEventListener("lost", resolve);
				});
				return HttpResponse.error();
			},
			{ once: true },
		),
	);
	await startToWrite("Fold both");
	await userEvent.tab();
	await waitFor(() => expect(saved()).toHaveLength(3));
	await write("Fold sums");
	answer.dispatchEvent(new Event("lost"));
	await done();
	await waitFor(() => expect(saved().at(-1)).toBe("Fold sums"), {
		timeout: 3500,
	});
	expect(saved()).toEqual(["", "Fold sums", "Fold both", "Fold sums"]);
	expect(await region()).toHaveTextContent("Fold sums");
});

it("does not count words as saved while it cannot know", async () => {
	const { saved, saveElsewhere } = keepDescription(["", "Fold sums"]);
	openApp(PAGE);
	await startToWrite("Fold both");
	server.use(
		handleSaveVersion(
			() => {
				saveElsewhere("Fold both");
				return HttpResponse.error();
			},
			{ once: true },
		),
		handleGetIssueChange(() => HttpResponse.error(), { once: true }),
	);
	await userEvent.tab();
	expect(await screen.findByText("Not saved")).toBeVisible();
	await write("Fold sums");
	expect(screen.queryByText("Saved")).toBeNull();
	await done();
	await waitFor(() => expect(saved().at(-1)).toBe("Fold sums"), {
		timeout: 3500,
	});
});

it("keeps refused words until the person changes them", async () => {
	const { saved } = keepDescription([""]);
	const { router } = openApp(PAGE);
	await startToWrite(REFUSED);
	await userEvent.tab();
	expect(await screen.findByText("Not saved")).toBeVisible();
	void router.navigate({ to: "/issues" });
	await userEvent.click(
		await screen.findByRole("button", { name: "Keep editing" }),
	);
	expect(router.state.location.pathname).toBe(PAGE);
	await write("Fold sums!");
	await done();
	await waitFor(() => expect(saved()).toEqual(["", "Fold sums!"]));
});

it("saves the last words of a person who leaves the page", async () => {
	const { saved } = keepDescription([""]);
	const { router } = openApp(PAGE);
	await startToWrite("Fold sums");
	await router.navigate({ to: "/issues" });
	expect(router.state.location.pathname).toBe("/issues");
	expect(saved()).toEqual(["", "Fold sums"]);
});

it("does not leave the page when somebody else was faster", async () => {
	const { saved, saveElsewhere } = keepDescription([""]);
	const { router } = openApp(PAGE);
	await startToWrite("Fold sums");
	saveElsewhere("Fold products");
	void router.navigate({ to: "/issues" });
	await userEvent.click(
		await screen.findByRole("button", { name: "Keep editing" }),
	);
	expect(await screen.findByText("bob saved version 2")).toBeVisible();
	expect(await box()).toHaveTextContent("Fold sums");
	expect(saved()).toEqual(["", "Fold products"]);
});

it("asks a person who leaves when the server does not answer", async () => {
	keepDescription([""]);
	const { router } = openApp(PAGE);
	server.use(handleSaveVersion(() => delay("infinite")));
	await startToWrite("Fold sums");
	void router.navigate({ to: "/issues" });
	expect(
		await screen.findByRole("button", { name: "Discard" }, { timeout: 3500 }),
	).toBeVisible();
});

it("drops the words of a person who says so", async () => {
	const { saved } = keepDescription([""]);
	const { router } = openApp(PAGE);
	let tries = 0;
	server.use(
		handleSaveVersion(() => {
			tries += 1;
			return HttpResponse.error();
		}),
	);
	await startToWrite("Fold sums");
	const left = router.navigate({ to: "/issues" });
	await userEvent.click(await screen.findByRole("button", { name: "Discard" }));
	await left;
	expect(router.state.location.pathname).toBe("/issues");
	const triesBefore = tries;
	await new Promise((resolve) => {
		setTimeout(resolve, 1500);
	});
	expect(tries).toBe(triesBefore);
	expect(saved()).toEqual([""]);
});

it("saves words that were there before a newer version", async () => {
	const { saved, saveElsewhere } = keepDescription(["", "Fold sums"]);
	const { queryClient } = openApp(PAGE);
	await startToWrite("Fold both");
	await userEvent.tab();
	await waitFor(() => expect(saved().at(-1)).toBe("Fold both"));
	saveElsewhere("Fold nothing");
	await queryClient.invalidateQueries({ queryKey: issueKeys.change(7) });
	await waitFor(async () =>
		expect(await box()).toHaveTextContent("Fold nothing"),
	);
	await write("Fold both");
	await userEvent.tab();
	await waitFor(() =>
		expect(saved().slice(-2)).toEqual(["Fold nothing", "Fold both"]),
	);
});

it("follows a newer version, but never replaces words of the person", async () => {
	const { saved, saveElsewhere } = keepDescription(["", "Fold sums"]);
	const { queryClient } = openApp(PAGE);
	const reload = () =>
		queryClient.invalidateQueries({ queryKey: issueKeys.change(7) });
	expect(await region()).toHaveTextContent("Fold sums");
	saveElsewhere("Fold products");
	await reload();
	await waitFor(async () =>
		expect(await region()).toHaveTextContent("Fold products"),
	);

	await startToWrite("Fold both");
	saveElsewhere("Fold nothing");
	await userEvent.tab();
	expect(await screen.findByText("bob saved version 4")).toBeVisible();
	expect(screen.getByRole("insertion")).toHaveTextContent("nothing");
	expect(await box()).toHaveTextContent("Fold both");
	expect(saved()).toHaveLength(4);
	await userEvent.click(
		screen.getByRole("button", { name: "Continue with my words" }),
	);
	await waitFor(() => expect(saved().at(-1)).toBe("Fold both"));
	await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});

it("shows, compares and restores a version", async () => {
	const { saved } = keepDescription(["", "Fold sums", "Fold products"]);
	const { router } = openApp(PAGE);
	const versions = await screen.findByRole("list", {
		name: "Versions of the description",
	});
	expect(within(versions).getAllByRole("link")).toHaveLength(1);
	await userEvent.click(
		within(versions).getByRole("button", { name: "Show 2 earlier saves" }),
	);
	await userEvent.click(
		within(versions).getByRole("link", { name: "Version 2" }),
	);
	const history = within(
		await screen.findByRole("dialog", {
			name: "History of the description of issue 7",
		}),
	);
	expect(await history.findByText("Fold sums")).toBeVisible();
	await userEvent.click(history.getByRole("link", { name: "Version 3" }));
	expect(await screen.findByRole("insertion")).toHaveTextContent(
		"Fold products",
	);
	await router.navigate({
		to: "/issues/$number/description/versions/$version",
		params: { number: 7, version: 3 },
		search: { since: 2 },
	});
	expect(await screen.findByRole("deletion")).toHaveTextContent("sums");
	expect(screen.getByRole("insertion")).toHaveTextContent("products");
	router.history.go(-2);
	await screen.findByText("Fold sums");
	await userEvent.click(
		screen.getByRole("button", { name: /^Restore this version/ }),
	);
	expect(await region()).toHaveTextContent("Fold sums");
	expect(router.state.location.pathname).toBe(PAGE);
	expect(saved()).toEqual(["", "Fold sums", "Fold products", "Fold sums"]);
});

it("has no list of versions before somebody wrote one", async () => {
	keepDescription([""]);
	openApp(PAGE);
	expect(await region()).toBeVisible();
	expect(
		screen.queryByRole("list", {
			name: "Versions of the description",
		}),
	).toBeNull();
});

it("says which version a run read", async () => {
	keepDescription(["", "Fold sums"]);
	const run: Run = {
		id: "01a2c1ba-0000-7000-8000-000000000001",
		product: "poggle",
		issue: { number: 7, attempt: 1 },
		job: "plan",
		place: { kind: "pod" },
		status: "passed",
		agent: null,
		model_answered: null,
		cost_micro_usd: null,
		conversation: { state: "missing" },
		description: 2,
		setup: null,
		summary: null,
		created_at: at(20),
	};
	server.use(
		handleGetIssueChange({
			body: { ...NO_CHANGE, runs: [run] },
		}),
		handleGetIssueHistory({
			body: {
				items: [
					{
						id: run.id,
						at: at(21),
						by: { kind: "app", name: "Geonosis", person: null },
						change: {
							kind: "run_ended",
							run: run.id,
							job: "plan",
							outcome: "passed",
							cause: null,
						},
					},
				],
				next: null,
			},
		}),
	);
	openApp(PAGE);
	const details = await screen.findByRole("button", { name: /Plan/ });
	await userEvent.click(details);
	expect(
		await screen.findByRole("link", { name: "Version 2" }),
	).toHaveAttribute("href", "/issues/7/description/versions/2");
});
