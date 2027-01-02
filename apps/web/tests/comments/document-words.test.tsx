import {
	handleGetGoal,
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
	handleListDocumentComments,
	handleListIssues,
	handleListVersions,
	handleReopenComment,
	handleResolveComment,
	handleSaveVersion,
	handleWriteDocumentComment,
} from "@geonosis/api/msw";
import type { Comment, DocumentSource } from "@geonosis/logic/comments";
import type { GoalText } from "@geonosis/logic/goals";
import type { ChangeDetails } from "@geonosis/logic/issues";
import {
	errorResponse,
	makeComment,
	makeDescription,
	makeGoal,
	makeIssue,
} from "@geonosis/logic/testing";
import type { TextQuote } from "@geonosis/ui/components/text-notes";
import { noop } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { setupApp } from "../app";
import { NO_CHANGE } from "../issues/no-change";
import { marker, openThread, showHidden } from "./open-thread";

const { server, openApp } = setupApp();

const GOAL = makeGoal({ edit: 4 });
const DESCRIPTION = makeDescription({
	number: 4,
	text: "Fold **all** sums.",
});

const inDescription = (version: number): DocumentSource => ({
	kind: "document",
	document: DESCRIPTION.document,
	version,
	field: "text",
});
const inGoal = (field: "why" | "interface"): DocumentSource => ({
	kind: "document",
	document: GOAL.document,
	version: 3,
	field,
});

let count = 0;

function commentOn(source: DocumentSource, exact: string): Comment {
	count += 1;
	return makeComment({
		id: `01a2c1ba-0000-7000-8000-3${String(count).padStart(11, "0")}`,
		about: {
			kind: "passage",
			source,
			quote: { exact, prefix: "", suffix: "" },
		},
		words: exact,
		text: `About ${exact}`,
	});
}

const showIssue = (change: Partial<ChangeDetails>) =>
	server.use(
		handleGetIssueChange({
			body: { ...NO_CHANGE, description: DESCRIPTION, ...change },
		}),
	);

function showQuote(text: string, quote: TextQuote) {
	const about = { kind: "passage", source: inDescription(1), quote } as const;
	showIssue({
		description: { ...DESCRIPTION, text },
		comments: [{ ...commentOn(about.source, quote.exact), about }],
	});
}

const showGoal = (text: Partial<GoalText>, comments: Comment[]) =>
	server.use(
		handleGetGoal({
			body: { ...GOAL, text: { ...GOAL.text, ...text } },
		}),
		handleListDocumentComments({ body: { items: comments } }),
	);

function select(element: HTMLElement) {
	act(() => {
		document.getSelection()?.selectAllChildren(element);
		document.dispatchEvent(new Event("selectionchange"));
	});
}

async function commentOnWords(words: string, text: string) {
	// A line of text stands there until the Markdown has loaded.
	select(
		await screen.findByText(words, {
			selector: "[data-slot=markdown-view] *",
		}),
	);
	await userEvent.click(screen.getByRole("button", { name: "Comment" }));
	const form = within(await screen.findByRole("form"));
	await waitFor(async () =>
		expect(await form.findByRole("textbox")).toHaveFocus(),
	);
	await userEvent.keyboard(text);
}

const send = () => userEvent.keyboard("{Control>}{Enter}{/Control}");

/** What the page sends, and to which document. */
function record(onSaved: (comment: Comment) => void) {
	const sent: unknown[] = [];
	server.use(
		handleWriteDocumentComment(async ({ params, request }) => {
			const body = await request.json();
			sent.push({ document: params.id, ...body });
			const { version, field, quote } = body;
			const source = { ...inDescription(version), field };
			const comment = {
				...commentOn({ ...source, document: params.id }, quote.exact),
				text: body.text,
			};
			onSaved(comment);
			return HttpResponse.json(comment, { status: 201 });
		}),
	);
	return sent;
}

beforeEach(() => {
	// jsdom has no layout.
	Range.prototype.getBoundingClientRect = () => new DOMRect();
	server.use(
		handleGetIssue({ body: makeIssue() }),
		handleGetIssueHistory({ body: { items: [], next: null } }),
		handleListVersions({ body: { items: [] } }),
		handleListIssues({ body: { items: [], next: null } }),
	);
});

describe("a comment on words of a description", () => {
	it("holds the version that the person read, and closes into a marker", async () => {
		const sent = record((comment) => showIssue({ comments: [comment] }));
		showIssue({});
		openApp("/issues/7");
		await commentOnWords("all", "Products too?");
		await send();

		expect(await marker("all")).toBeVisible();
		expect(screen.queryByText("Products too?")).toBeNull();
		expect(sent).toEqual([
			{
				document: DESCRIPTION.document,
				version: 4,
				field: "text",
				quote: { exact: "all", prefix: "Fold ", suffix: " sums." },
				text: "Products too?",
			},
		]);
		expect(screen.getByText("all", { selector: "mark" })).toBeVisible();
		const thread = await openThread("all");
		expect(thread.getByText("Products too?")).toBeVisible();
		expect(thread.queryByRole("textbox")).toBeNull();
	});

	it("stays on its words when the text around them changed", async () => {
		showIssue({ comments: [commentOn(inDescription(1), "sums")] });
		openApp("/issues/7");
		const thread = await openThread("sums");
		expect(thread.getByText("About sums")).toBeVisible();
		expect(screen.getByText("sums", { selector: "mark" })).toBeVisible();
		expect(screen.queryByText(/These words were in/)).toBeNull();
	});

	it.each(["Fold all sums.", ""])(
		"says where its words were when they are gone from “%s”",
		async (text) => {
			showIssue({
				description: { ...DESCRIPTION, text },
				comments: [commentOn(inDescription(2), "products")],
			});
			openApp("/issues/7");
			await showHidden("1 comment on earlier words");
			expect(await screen.findByText("About products")).toBeVisible();
			expect(screen.getByText(/These words were in/)).toBeVisible();
			expect(screen.getByRole("link", { name: "version 2" })).toHaveAttribute(
				"href",
				"/issues/7/description/versions/2",
			);
		},
	);

	it.each([
		["Show an export button there.", "export button", "Add the ", " here."],
		["Do it!", "it", "Do ", "!"],
		["Ask now.\n\nFeed the cat", "cat", "Feed the ", ""],
		["the cat\n\nsat", "cat", "A ", " sits."],
	])("finds its words in “%s”", async (text, exact, prefix, suffix) => {
		showQuote(text, { exact, prefix, suffix });
		openApp("/issues/7");
		expect(await marker(exact)).toBeVisible();
		expect(screen.getByText(exact, { selector: "mark" })).toBeVisible();
	});

	it.each(["Ask someone in education.", "Feed the category daily."])(
		"does not take a part of a word in “%s”",
		async (text) => {
			showQuote(text, { exact: "cat", prefix: "Feed the ", suffix: " daily." });
			openApp("/issues/7");
			await showHidden("1 comment on earlier words");
			expect(await screen.findByText("About cat")).toBeVisible();
			expect(screen.getByText(/These words were in/)).toBeVisible();
		},
	);

	it("stands with the others on its words, whatever their version", async () => {
		showIssue({
			comments: [
				commentOn(inDescription(1), "sums"),
				commentOn(inDescription(4), "sums"),
			],
		});
		openApp("/issues/7");
		const thread = await openThread("sums");
		expect(thread.getAllByText("About sums")).toHaveLength(2);
	});

	it("is sent once, also when its form goes away meanwhile", async () => {
		showIssue({});
		server.use(handleWriteDocumentComment(() => new Promise<never>(() => {})));
		openApp("/issues/7");
		await commentOnWords("all", "Products too?");
		await send();
		await userEvent.click(
			screen.getByRole("button", { name: /^Edit description/ }),
		);
		await userEvent.click(await screen.findByRole("button", { name: "Done" }));
		await openThread("all");
		const form = within(await screen.findByRole("form"));
		expect(form.getByRole("button", { name: /^Comment/ })).toHaveAttribute(
			"aria-disabled",
			"true",
		);
	});

	it("waits until the words are saved", async () => {
		showIssue({});
		server.use(handleSaveVersion(() => new Promise<never>(() => {})));
		openApp("/issues/7");
		await userEvent.click(
			await screen.findByRole("button", { name: /^Edit description/ }),
		);
		await userEvent.type(
			await screen.findByRole("textbox", { name: "Description" }),
			"New ",
		);
		await userEvent.click(screen.getByRole("button", { name: "Done" }));
		select(await screen.findByText("all", { selector: "strong" }));
		expect(screen.queryByRole("button", { name: "Comment" })).toBeNull();
	});

	it("does not start to edit the text when a person clicks on it", async () => {
		showIssue({ comments: [commentOn(inDescription(4), "sums")] });
		openApp("/issues/7");
		const thread = await openThread("sums");
		await userEvent.click(thread.getByText("About sums"));
		expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
		await userEvent.keyboard("{Escape}");
		await userEvent.click(screen.getByText("all"));
		expect(screen.getByRole("button", { name: "Done" })).toBeVisible();
	});
});

describe("a thread beside its words", () => {
	it("keeps an unsent reply when it closes and another one opens", async () => {
		showIssue({
			comments: [
				commentOn(inDescription(4), "Fold"),
				commentOn(inDescription(4), "sums"),
			],
		});
		openApp("/issues/7");
		const first = await openThread("Fold");
		await userEvent.click(first.getByRole("button", { name: /^Reply to/ }));
		await userEvent.type(await first.findByRole("textbox"), "Yes");
		await userEvent.keyboard("{Escape}");
		const second = await openThread("sums");
		expect(second.getByText("About sums")).toBeVisible();
		expect(screen.queryByText("About Fold")).toBeNull();
		const again = await openThread("Fold");
		expect(await again.findByRole("textbox")).toHaveTextContent("Yes");
	});

	it("leaves nothing behind when a person writes nothing", async () => {
		showIssue({});
		openApp("/issues/7");
		await commentOnWords("all", "{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(screen.queryByText("all", { selector: "mark" })).toBeNull();
	});

	it("gives the focus to the text then, and not to another comment", async () => {
		showIssue({ comments: [commentOn(inDescription(4), "sums")] });
		openApp("/issues/7");
		await marker("sums");
		await commentOnWords("all", "{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		await waitFor(() =>
			expect(document.activeElement).toHaveTextContent("Fold all sums."),
		);
	});

	it("keeps a thread open when the answer for another one comes late", async () => {
		let answer: () => void = noop;
		const settled = commentOn(inDescription(4), "sums");
		const other = commentOn(inDescription(4), "Fold");
		server.use(
			handleResolveComment(async () => {
				await new Promise<void>((resolve) => {
					answer = resolve;
				});
				const resolved = { by: "ada", at: "2026-12-29T10:00:00Z" };
				showIssue({ comments: [{ ...settled, resolved }, other] });
				return new HttpResponse(null, { status: 204 });
			}),
		);
		showIssue({ comments: [settled, other] });
		openApp("/issues/7");
		const first = await openThread("sums");
		await userEvent.click(first.getByRole("button", { name: /^Resolve/ }));
		await userEvent.keyboard("{Escape}");
		const second = await openThread("Fold");
		await userEvent.click(second.getByRole("button", { name: /^Reply/ }));
		const box = await second.findByRole("textbox");
		await waitFor(() => expect(box).toHaveFocus());
		answer();
		expect(await screen.findByText("1 resolved comment")).toBeInTheDocument();
		expect(box).toBeVisible();
		expect(box).toHaveFocus();
	});

	it("opens a reopened comment also after one whose words are gone", async () => {
		const resolved = { by: "ada", at: "2026-12-29T10:00:00Z" };
		const lost = commentOn(inDescription(1), "gone");
		const here = commentOn(inDescription(4), "sums");
		showIssue({
			comments: [
				{ ...lost, resolved },
				{ ...here, resolved },
			],
		});
		server.use(
			handleReopenComment(({ params }) => {
				showIssue({
					comments: [
						lost,
						params.id === lost.id ? { ...here, resolved } : here,
					],
				});
				return new HttpResponse(null, { status: 204 });
			}),
		);
		openApp("/issues/7");
		await showHidden("2 resolved comments");
		await userEvent.click(
			screen.getByRole("button", { name: "Reopen the comment “About gone”" }),
		);
		await screen.findByText("1 comment on earlier words", { exact: false });
		await userEvent.click(
			screen.getByRole("button", { name: "Reopen the comment “About sums”" }),
		);
		const dialog = within(await screen.findByRole("dialog"));
		expect(dialog.getByText("About sums")).toBeVisible();
	});

	it("counts each comment on words that are gone", async () => {
		showIssue({
			comments: [
				commentOn(inDescription(1), "gone"),
				commentOn(inDescription(1), "gone"),
			],
		});
		openApp("/issues/7");
		await showHidden("2 comments on earlier words");
		expect(screen.getAllByText("About gone")).toHaveLength(2);
	});

	it("opens with Ctrl+Alt+M on the selected words", async () => {
		showIssue({});
		openApp("/issues/7");
		select(await screen.findByText("all", { selector: "strong" }));
		await userEvent.keyboard("{Control>}{Alt>}m{/Alt}{/Control}");
		expect(await screen.findByRole("form")).toHaveAccessibleName(
			"Comment on “all”",
		);
		expect(screen.queryByRole("toolbar")).toBeNull();
	});

	it("leaves the text when it is resolved, and opens when it is reopened", async () => {
		const comment = commentOn(inDescription(4), "sums");
		const resolved = { by: "ada", at: "2026-12-29T10:00:00Z" };
		server.use(
			handleResolveComment(() => {
				showIssue({ comments: [{ ...comment, resolved }] });
				return new HttpResponse(null, { status: 204 });
			}),
			handleReopenComment(() => {
				showIssue({ comments: [comment] });
				return new HttpResponse(null, { status: 204 });
			}),
		);
		showIssue({ comments: [comment] });
		openApp("/issues/7");
		const thread = await openThread("sums");
		await userEvent.click(thread.getByRole("button", { name: /^Resolve/ }));
		await showHidden("1 resolved comment");
		expect(screen.queryByText("sums", { selector: "mark" })).toBeNull();
		expect(screen.queryByText(/These words were in/)).toBeNull();
		await userEvent.click(screen.getByRole("button", { name: /^Reopen/ }));
		const dialog = within(await screen.findByRole("dialog"));
		expect(dialog.getByText("About sums")).toBeVisible();
	});
});

describe("a comment on words of a goal", () => {
	it("is written on the page of the goal", async () => {
		const why = "Programs start faster";
		const sent = record((comment) => showGoal({ why }, [comment]));
		showGoal({ why }, []);
		openApp("/goals/3");
		await commentOnWords(why, "Which ones?");
		await send();
		const thread = await openThread(why);
		expect(thread.getByText("Which ones?")).toBeVisible();
		expect(sent).toEqual([
			{
				document: GOAL.document,
				version: 4,
				field: "why",
				quote: { exact: why, prefix: "", suffix: "" },
				text: "Which ones?",
			},
		]);
	});

	it("says where its words were when they are gone, also without an interface", async () => {
		showGoal({ interface: "" }, [
			commentOn(inGoal("why"), "slow"),
			commentOn(inGoal("interface"), "poggle run"),
		]);
		openApp("/goals/3");
		const [why, interfaceLine] = await screen.findAllByRole("button", {
			name: "1 comment on earlier words",
		});
		if (!why || !interfaceLine) throw new Error("a text has no line");
		await userEvent.click(why);
		await userEvent.click(interfaceLine);
		expect(await screen.findByText("About slow")).toBeVisible();
		expect(screen.getByText("About poggle run")).toBeVisible();
		for (const link of screen.getAllByRole("link", { name: "version 3" }))
			expect(link).toHaveAttribute("href", "/goals/3/versions/3");
	});

	it("is on the page of each issue, also one on the interface", async () => {
		showIssue({
			goal: { ...GOAL, text: { ...GOAL.text, why: "Programs start faster" } },
			comments: [
				commentOn(inGoal("why"), "faster"),
				commentOn(inGoal("interface"), "poggle run"),
			],
		});
		openApp("/issues/7");
		const list = within(
			await screen.findByRole("list", { name: "Comments on the goal" }),
		);
		for (const words of ["faster", "poggle run"]) {
			expect(list.getByText(words)).toBeVisible();
			expect(list.getByText(`About ${words}`)).toBeVisible();
		}
		for (const link of list.getAllByRole("link", { name: "version 3" }))
			expect(link).toHaveAttribute("href", "/goals/3/versions/3");
	});

	it("keeps what a person writes while they edit the goal", async () => {
		showGoal({ why: "Programs start faster" }, []);
		openApp("/goals/3");
		await commentOnWords("Programs start faster", "Which ones?");
		await userEvent.click(screen.getByRole("button", { name: /^Edit/ }));
		await userEvent.click(
			await screen.findByRole("button", { name: /^Cancel/ }),
		);
		const thread = await openThread("Programs start faster");
		expect(await thread.findByRole("textbox")).toHaveTextContent("Which ones?");
	});

	it("asks before a person leaves the editor of the goal with an unsent one", async () => {
		showGoal({ why: "Programs start faster" }, []);
		openApp("/goals/3");
		await commentOnWords("Programs start faster", "Which ones?");
		await userEvent.click(screen.getByRole("button", { name: /^Edit/ }));
		await screen.findByRole("button", { name: /^Cancel/ });
		await userEvent.click(
			within(screen.getByRole("main")).getByRole("link", { name: "Goals" }),
		);
		expect(await screen.findByRole("alertdialog")).toBeVisible();
	});

	it("does not hide the goal when the comments fail", async () => {
		showGoal({ why: "Programs start faster" }, []);
		server.use(
			handleListDocumentComments(() => errorResponse("document_not_found")),
		);
		openApp("/goals/3");
		expect(await screen.findByText("Programs start faster")).toBeVisible();
		expect(await screen.findByRole("alert")).toBeVisible();
	});
});
