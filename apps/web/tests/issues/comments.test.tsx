import {
	handleGetIssue,
	handleGetIssueChange,
	handleGetIssueHistory,
	handleGetMap,
	handleReopenComment,
	handleReplyToComment,
	handleResolveComment,
	handleWriteComment,
} from "@geonosis/api/msw";
import type { Comment, CommentPart } from "@geonosis/logic/comments";
import {
	type ChangeDetails,
	type Decision,
	type IssueEvent,
	issueChangeQueryOptions,
} from "@geonosis/logic/issues";
import type { MapDifference } from "@geonosis/logic/maps";
import {
	errorResponse,
	makeComment as commentOf,
	makeCover,
	makeGoal,
	makeIssue,
	makeReply,
} from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { setupApp } from "../app";
import { NO_CHANGE } from "./no-change";

const { server, openApp } = setupApp();

const AT = "2026-12-29T10:00:00Z";
const LIBRARY: MapDifference = {
	kind: "library_added",
	part: "delivery",
	library: "date-fns",
};

const criterion = (revision: number): CommentPart => ({
	kind: "cover",
	cover: { kind: "criterion", id: "date", revision },
});
const ABOUT_THE_LIBRARY: CommentPart = {
	kind: "map_change",
	difference: LIBRARY,
};

const CHANGE: ChangeDetails = {
	...NO_CHANGE,
	covers: [
		makeCover({ covered: { kind: "criterion", id: "date", revision: 2 } }),
	],
	planned_map: [LIBRARY],
};

const GOAL_QUESTION: Decision = {
	id: "01a2c1ba-0000-7000-8000-000000000001",
	product: "shop",
	subject: { kind: "goal", goal: 3 },
	version: "the goal",
	question: "Do you want this goal?",
	input: { kind: "pick", options: ["yes", "no"] },
	state: { kind: "open", asked: "ada" },
};

let count = 0;

function makeComment(fields: Partial<Comment> = {}): Comment {
	count += 1;
	return commentOf({
		id: `01a2c1ba-0000-7000-8000-2${String(count).padStart(11, "0")}`,
		...fields,
	});
}

const show = (change: Partial<ChangeDetails> = {}) =>
	server.use(handleGetIssueChange({ body: { ...CHANGE, ...change } }));

async function open(change: Partial<ChangeDetails> = {}) {
	show(change);
	const app = openApp("/issues/7");
	await screen.findByRole("heading", { name: "What must be true" });
	return app;
}

const button = (name: string) => screen.getByRole("button", { name });
const submit = () =>
	within(screen.getByRole("form")).getByRole("button", { name: /^Comment/ });
const field = () =>
	screen.findByRole("textbox", { name: "Comment for the next agent" });
const row = (text: string) => {
	const item = screen.getByText(text).closest("li");
	if (item === null) throw new Error(`${text} has no row`);
	return within(item);
};

function record(respond: () => Response) {
	const sent: unknown[] = [];
	server.use(
		handleWriteComment(async ({ request }) => {
			sent.push(await request.json());
			return respond();
		}),
	);
	return sent;
}

beforeEach(() => {
	server.use(
		handleGetIssue({ body: makeIssue({ goal: 3 }) }),
		handleGetIssueHistory({ body: { items: [], next: null } }),
		handleGetMap(() => errorResponse("map_not_found")),
	);
});

const goalWithTheCriterion = () =>
	makeGoal({
		text: {
			...makeGoal().text,
			criteria: [
				{ id: "date", revision: 2, text: "It shows a date", check: "Open it" },
			],
		},
	});

describe("a comment on a part of an issue", () => {
	it("is written and resolved by keyboard alone", async () => {
		const comment = makeComment({ by: "ada", text: "Use the local time" });
		const sent = record(() => {
			show({ comments: [comment] });
			return HttpResponse.json(comment, { status: 201 });
		});
		const { container } = await open();
		const user = userEvent.setup();
		button("Comment on “It shows a date”").focus();
		await user.keyboard("{Enter}");
		await waitFor(async () => expect(await field()).toHaveFocus());
		await expectNoAxeViolations(container);
		await user.keyboard("Use the local time");
		await user.tab();
		expect(submit()).toHaveFocus();
		await user.keyboard("{Enter}");
		expect(
			await row("It shows a date").findByText(/Use the local time/),
		).toBeVisible();
		expect(sent).toEqual([{ about: criterion(2), text: "Use the local time" }]);
		expect(screen.queryByRole("textbox")).toBeNull();
		expect(button("Comment on “It shows a date”")).toHaveFocus();
		await expectNoAxeViolations(container);
	});

	it("can be about a planned change of the map, and not about another one", async () => {
		const other: MapDifference = { kind: "part_added", part: "parcels" };
		const sent = record(() =>
			HttpResponse.json(makeComment(), { status: 201 }),
		);
		await open({ proof: { code: [], map: [LIBRARY, other] } });
		expect(
			screen.queryByRole("button", { name: "Comment on “parcels”" }),
		).toBeNull();
		await userEvent.click(button("Comment on “delivery: date-fns”"));
		await userEvent.type(await field(), "Is it needed?");
		await userEvent.click(submit());
		await waitFor(() =>
			expect(sent).toEqual([
				{ about: ABOUT_THE_LIBRARY, text: "Is it needed?" },
			]),
		);
	});

	it("can be about a criterion while the goal waits for a yes", async () => {
		await open({
			...NO_CHANGE,
			goal: goalWithTheCriterion(),
			decisions: [GOAL_QUESTION],
			comments: [makeComment()],
		});
		expect(row("It shows a date").getByText(/Ours or theirs/)).toBeVisible();
		expect(button("Comment on “It shows a date”")).toBeVisible();
		expect(screen.queryByText("Comments on the goal")).toBeNull();
	});

	it("has one place when a planned issue gets a new goal", async () => {
		await open({
			goal: goalWithTheCriterion(),
			decisions: [GOAL_QUESTION],
			comments: [makeComment()],
		});
		expect(screen.getAllByText(/Ours or theirs/)).toHaveLength(1);
		await userEvent.click(button("Comment on “It shows a date”"));
		await waitFor(async () => expect(await field()).toHaveFocus());
	});

	it("can still be sent when the goal gets its yes meanwhile", async () => {
		const goal = goalWithTheCriterion();
		const sent = record(() =>
			HttpResponse.json(makeComment(), { status: 201 }),
		);
		const { queryClient } = await open({
			...NO_CHANGE,
			goal,
			decisions: [GOAL_QUESTION],
		});
		await userEvent.click(button("Comment on “It shows a date”"));
		await userEvent.type(await field(), "Why?");
		show({ ...NO_CHANGE, goal });
		await queryClient.invalidateQueries();
		expect(
			await screen.findByRole("list", { name: "Comments on the goal" }),
		).toHaveTextContent("It shows a date");
		expect(await field()).toHaveTextContent("Why?");
		await userEvent.click(submit());
		await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
		expect(sent).toEqual([{ about: criterion(2), text: "Why?" }]);
	});

	it("does not open again when nothing was written", async () => {
		const goal = goalWithTheCriterion();
		const { queryClient } = await open({
			...NO_CHANGE,
			goal,
			decisions: [GOAL_QUESTION],
		});
		await userEvent.click(button("Comment on “It shows a date”"));
		show({ ...NO_CHANGE, goal });
		await queryClient.invalidateQueries();
		await waitFor(() =>
			expect(screen.queryByText(GOAL_QUESTION.question)).toBeNull(),
		);
		expect(screen.queryByRole("textbox")).toBeNull();
	});

	it("needs words, and can be cancelled", async () => {
		const sent = record(() => new HttpResponse(null, { status: 204 }));
		await open();
		await userEvent.click(button("Comment on “It shows a date”"));
		await userEvent.type(await field(), " ");
		await userEvent.click(submit());
		expect(await screen.findByText("This field is required.")).toBeVisible();
		await userEvent.click(button("Cancel"));
		expect(screen.queryByRole("textbox")).toBeNull();
		expect(button("Comment on “It shows a date”")).toHaveFocus();
		expect(sent).toEqual([]);
	});

	it("keeps its text when it does not arrive", async () => {
		record(() => HttpResponse.error());
		await open();
		await userEvent.click(button("Comment on “It shows a date”"));
		await userEvent.type(await field(), "Why?");
		await userEvent.click(submit());
		expect(
			await screen.findByText(/It may still have saved this/),
		).toBeVisible();
		expect(await field()).toHaveTextContent("Why?");
		expect(submit()).toBeEnabled();
	});

	it("keeps its text when the part changed meanwhile", async () => {
		record(() => {
			show({ covers: [], planned_map: [] });
			return errorResponse("outdated");
		});
		await open();
		await userEvent.click(button("Comment on “It shows a date”"));
		await userEvent.type(await field(), "Why?");
		await userEvent.click(submit());
		const status = await screen.findByText(/changed while you wrote/);
		expect(status.closest("output")).toHaveTextContent(
			/“It shows a date” changed while you wrote.*You wrote:Why\?$/,
		);
	});

	it("stays there with the words that it was about", async () => {
		const older = makeComment({
			about: criterion(1),
			words: "It shows a day",
			text: "Which day?",
		});
		const gone = makeComment({
			about: {
				kind: "map_change",
				difference: { ...LIBRARY, library: "luxon" },
			},
			words: JSON.stringify({ ...LIBRARY, library: "luxon" }),
			text: "No second one",
		});
		const { container } = await open({
			comments: [older, makeComment(), gone],
		});
		const list = screen.getByRole("list", {
			name: "Comments on an earlier version",
		});
		expect(list).toHaveTextContent(
			/^It shows a day.*bob.*Which day\?.*delivery: luxon \(New library\).*bob.*No second one/,
		);
		expect(list).not.toHaveTextContent("Ours or theirs");
		expect(row("It shows a date").getByText(/Ours or theirs/)).toBeVisible();
		await expectNoAxeViolations(container);
	});

	it("is listed on its own while its criterion has no row", async () => {
		const goal = makeGoal();
		const [first] = goal.text.criteria;
		if (!first) throw new Error("the goal has no criterion");
		const about: CommentPart = {
			kind: "cover",
			cover: { kind: "criterion", id: first.id, revision: first.revision },
		};
		await open({ covers: [], goal, comments: [makeComment({ about })] });
		expect(
			screen.getByRole("list", { name: "Comments on the goal" }),
		).toHaveTextContent("Ours or theirs?");
		expect(screen.queryByText("Comments on an earlier version")).toBeNull();
	});

	it("is counted beside the answers to an open question", async () => {
		await open({
			decisions: [GOAL_QUESTION],
			comments: [makeComment(), makeComment({ about: ABOUT_THE_LIBRARY })],
		});
		const question = screen.getByRole("form", { name: GOAL_QUESTION.question });
		expect(within(question).getByText("2 open comments")).toBeVisible();
	});

	it("is in the history with who resolved it", async () => {
		const comment = makeComment();
		const event = (
			id: string,
			name: string,
			kind: "commented" | "comment_resolved",
		): IssueEvent => ({
			id,
			at: AT,
			by: { kind: "person", name },
			change: { kind, comment },
		});
		server.use(
			handleGetIssueHistory({
				body: {
					items: [
						event(makeComment().id, "ada", "comment_resolved"),
						event(makeComment().id, "bob", "commented"),
					],
					next: null,
				},
			}),
		);
		await open();
		const history = await screen.findByRole("list", { name: "Activity" });
		const lines = within(history).getAllByRole("listitem");
		expect(lines[0]).toHaveTextContent(
			"ada resolved the comment of bob: Ours or theirs?",
		);
		expect(lines[1]).toHaveTextContent("bob commented on “It shows a date”");
		expect(lines[1]).toHaveTextContent("Ours or theirs?");
	});

	it("that arrives meanwhile does not touch what a person writes", async () => {
		const { router, queryClient } = await open();
		await userEvent.click(button("Comment on “It shows a date”"));
		await userEvent.type(await field(), "Why?");
		show({ comments: [makeComment()] });
		const { client } = router.options.context;
		await queryClient.refetchQueries(issueChangeQueryOptions(client, 7));
		expect(await screen.findByText(/Ours or theirs/)).toBeVisible();
		expect(await field()).toHaveTextContent("Why?");
	});
});

const RESOLVED = { by: "ada", at: AT };

/** A server that keeps one comment. */
function serve(comment: Comment) {
	const sent: unknown[] = [];
	let kept = comment;
	const settle = (resolved: Comment["resolved"]) => {
		kept = { ...kept, resolved };
		show({ comments: [kept] });
	};
	server.use(
		handleResolveComment(() => {
			sent.push("resolve");
			settle(RESOLVED);
			return new HttpResponse(null, { status: 204 });
		}),
		handleReopenComment(() => {
			sent.push("reopen");
			settle(null);
			return new HttpResponse(null, { status: 204 });
		}),
		handleReplyToComment(async ({ request }) => {
			const body = await request.json();
			sent.push(body);
			const reply = makeReply({ text: body.text });
			kept = { ...kept, replies: [...kept.replies, reply] };
			settle(body.resolve ? RESOLVED : null);
			return HttpResponse.json(reply, { status: 201 });
		}),
	);
	return sent;
}

const replyField = () => screen.findByRole("textbox", { name: "Reply" });

describe("the thread of a comment", () => {
	it("is resolved, found and reopened by keyboard alone", async () => {
		const sent = serve(makeComment());
		const { container } = await open({ comments: [makeComment()] });
		const user = userEvent.setup();
		button("Resolve the comment “Ours or theirs?”").focus();
		await user.keyboard("{Enter}");
		const found = await screen.findByRole("button", {
			name: "Show 1 resolved comment",
		});
		expect(screen.queryByText("Ours or theirs?")).toBeNull();
		expect(button("Comment on “It shows a date”")).toHaveFocus();
		await user.tab();
		expect(found).toHaveFocus();
		await user.keyboard("{Enter}");
		expect(
			await row("It shows a date").findByText("Ours or theirs?"),
		).toBeVisible();
		expect(screen.getByText(/resolved this/)).toHaveTextContent(
			/^ada resolved this/,
		);
		await expectNoAxeViolations(container);
		const reopen = button("Reopen the comment “Ours or theirs?”");
		reopen.focus();
		await user.keyboard("{Enter}");
		await screen.findByRole("button", {
			name: "Resolve the comment “Ours or theirs?”",
		});
		expect(screen.queryByText(/resolved this/)).toBeNull();
		expect(sent).toEqual(["resolve", "reopen"]);
	});

	it("takes a reply and stays open", async () => {
		const comment = makeComment();
		const sent = serve(comment);
		const { container } = await open({ comments: [comment] });
		const user = userEvent.setup();
		await user.click(button("Reply to “Ours or theirs?”"));
		await waitFor(async () => expect(await replyField()).toHaveFocus());
		await expectNoAxeViolations(container);
		await user.keyboard("Ours{Control>}{Enter}{/Control}");
		expect(await row("It shows a date").findByText("Ours")).toBeVisible();
		expect(screen.queryByRole("textbox")).toBeNull();
		expect(button("Resolve the comment “Ours or theirs?”")).toHaveFocus();
		expect(sent).toEqual([{ text: "Ours", resolve: false }]);
	});

	it.each([
		["with the button", "Ours{Tab}{Tab}{Enter}"],
		["with its keys", "Ours{Control>}{Alt>}{Enter}{/Alt}{/Control}"],
	])("is resolved together with a reply, %s", async (_, keys) => {
		const comment = makeComment();
		const sent = serve(comment);
		await open({ comments: [comment] });
		const user = userEvent.setup();
		await user.click(button("Reply to “Ours or theirs?”"));
		await waitFor(async () => expect(await replyField()).toHaveFocus());
		await user.keyboard(keys);
		await user.click(
			await screen.findByRole("button", { name: "Show 1 resolved comment" }),
		);
		expect(await screen.findByText("Ours")).toBeVisible();
		expect(sent).toEqual([{ text: "Ours", resolve: true }]);
	});

	it("opens again with a reply to a resolved comment", async () => {
		const comment = makeComment({ resolved: RESOLVED });
		const sent = serve(comment);
		await open({ comments: [comment] });
		await userEvent.click(button("Show 1 resolved comment"));
		await userEvent.click(button("Reply to “Ours or theirs?”"));
		await userEvent.type(await replyField(), "Not yet");
		expect(screen.queryByRole("button", { name: /and resolve/ })).toBeNull();
		await userEvent.click(screen.getByRole("button", { name: /and reopen/ }));
		expect(
			await screen.findByRole("button", {
				name: "Resolve the comment “Ours or theirs?”",
			}),
		).toBeVisible();
		expect(sent).toEqual([{ text: "Not yet", resolve: false }]);
	});

	it("keeps a reply that does not arrive, also when another person resolves it", async () => {
		const comment = makeComment();
		server.use(handleReplyToComment(() => HttpResponse.error()));
		const { queryClient } = await open({ comments: [comment] });
		await userEvent.click(button("Reply to “Ours or theirs?”"));
		await userEvent.type(await replyField(), "Ours");
		await userEvent.keyboard("{Control>}{Enter}{/Control}");
		expect(
			await screen.findByText(/It may still have saved this/),
		).toBeVisible();
		show({ comments: [{ ...comment, resolved: RESOLVED }] });
		await queryClient.invalidateQueries();
		expect(await screen.findByText(/resolved this/)).toBeVisible();
		expect(await replyField()).toHaveTextContent("Ours");
	});

	it("asks before a navigation drops a reply", async () => {
		const { router } = await open({ comments: [makeComment()] });
		await userEvent.click(button("Reply to “Ours or theirs?”"));
		await userEvent.type(await replyField(), "Ours");
		void router.navigate({ to: "/issues" });
		expect(await screen.findByText("Discard changes?")).toBeVisible();
	});

	it("keeps a reply while the conversation of a run opens beside it", async () => {
		const search = { run: "01a2c1ba-0000-7000-8000-000000000001" };
		const { router } = await open({ comments: [makeComment()] });
		await userEvent.click(button("Reply to “Ours or theirs?”"));
		await userEvent.type(await replyField(), "Ours");
		await act(() =>
			router.navigate({
				to: "/issues/$number",
				params: { number: 7 },
				search,
			}),
		);
		expect(router.state.location.search).toEqual(search);
		expect(screen.queryByText("Discard changes?")).toBeNull();
		expect(await replyField()).toHaveTextContent("Ours");
	});

	it("says when it could not be resolved", async () => {
		server.use(handleResolveComment(() => errorResponse("internal")));
		await open({ comments: [makeComment()] });
		const resolve = button("Resolve the comment “Ours or theirs?”");
		await userEvent.click(resolve);
		await waitFor(() => expect(resolve).toBeEnabled());
		expect(resolve.closest("[data-slot=thread]")).toHaveTextContent(
			"We hit an unexpected problem.",
		);
	});

	it("shows Markdown, and only its words in a name", async () => {
		await open({
			comments: [
				makeComment({
					text: "Use **local** time",
					replies: [makeReply({ text: "- one\n- two" })],
				}),
			],
		});
		expect(button("Reply to “Use local time”")).toBeVisible();
		expect(
			await screen.findByText("local", { selector: "strong" }),
		).toBeVisible();
		expect(await screen.findByText("two", { selector: "li *" })).toBeVisible();
	});

	it("is not counted beside a question once it is resolved", async () => {
		await open({
			decisions: [GOAL_QUESTION],
			comments: [makeComment(), makeComment({ resolved: RESOLVED })],
		});
		expect(screen.getByText("1 open comment")).toBeVisible();
	});

	it("keeps its place on an earlier version when it is resolved", async () => {
		await open({
			comments: [
				makeComment({
					about: criterion(1),
					words: "It shows a day",
					resolved: RESOLVED,
				}),
			],
		});
		expect(screen.queryByText("It shows a day")).toBeNull();
		await userEvent.click(button("Show 1 resolved comment"));
		expect(
			screen.getByRole("list", { name: "Comments on an earlier version" }),
		).toHaveTextContent(/It shows a day.*Ours or theirs/);
	});

	it("keeps the box of a reply when its part changes", async () => {
		const comment = makeComment({ about: criterion(2) });
		const { queryClient } = await open({ comments: [comment] });
		await userEvent.click(button("Reply to “Ours or theirs?”"));
		await userEvent.type(await replyField(), "Ours");
		show({ comments: [{ ...comment, about: criterion(1) }] });
		await queryClient.invalidateQueries();
		const earlier = await screen.findByRole("list", {
			name: "Comments on an earlier version",
		});
		expect(await within(earlier).findByRole("textbox")).toHaveTextContent(
			"Ours",
		);
	});

	it("is in the history with its replies", async () => {
		const comment = makeComment();
		const by = { kind: "person", name: "ada" } as const;
		server.use(
			handleGetIssueHistory({
				body: {
					items: [
						{
							id: makeComment().id,
							at: AT,
							by,
							change: { kind: "comment_reopened", comment },
						},
						{
							id: makeComment().id,
							at: AT,
							by,
							change: { kind: "comment_replied", comment, reply: makeReply() },
						},
					],
					next: null,
				},
			}),
		);
		await open();
		const history = await screen.findByRole("list", { name: "Activity" });
		const lines = within(history).getAllByRole("listitem");
		expect(lines[0]).toHaveTextContent(
			"ada reopened the comment of bob: Ours or theirs?",
		);
		expect(lines[1]).toHaveTextContent(
			/ada replied to the comment of bob: Ours or theirs\?.*Ours$/,
		);
	});
});
