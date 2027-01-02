import { Changes, useChanges } from "@geonosis/ui/components/changes";
import {
	InlineMarkdownDiff,
	MarkdownDiff,
} from "@geonosis/ui/components/markdown";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MarkdownDiffContent } from "../../src/components/markdown/markdown-diff-content";

const words = (role: "insertion" | "deletion") =>
	screen.queryAllByRole(role).map(({ textContent }) => textContent);

function changesOf(before: string, after: string) {
	const { container } = render(
		<MarkdownDiffContent before={before} after={after} />,
	);
	return {
		container,
		gone: words("deletion"),
		come: words("insertion"),
	};
}

describe("MarkdownDiff", () => {
	it("marks words inside a formatted text, and keeps its format", () => {
		const { container, gone, come } = changesOf(
			"## Fold\n\nIt folds **all sums** of a program.",
			"## Fold\n\nIt folds **all products** of a program.",
		);
		expect(gone).toEqual(["sums"]);
		expect(come).toEqual(["products"]);
		expect(screen.getByRole("heading", { name: "Fold" })).toBeVisible();
		expect(screen.getByText("products").closest("strong")).not.toBeNull();
		expect(container.querySelectorAll("p")).toHaveLength(1);
	});

	it.each([
		["a paragraph", "One line.", "One line.\n\nAnother text.", "Another text."],
		["an item", "- one\n- two", "- one\n- two\n- three", "three"],
		["a row", "| a |\n| --- |\n| b |", "| a |\n| --- |\n| b |\n| c |", "c"],
		["a fence", "Run it.", "Run it.\n\n```\npoggle\n```", "poggle"],
	])("marks %s that came, and one that went", (_, short, long, word) => {
		const came = changesOf(short, long);
		expect(came.gone).toEqual([]);
		expect(came.come).toEqual([word]);
		document.body.replaceChildren();
		const went = changesOf(long, short);
		expect(went.gone).toEqual([word]);
		expect(went.come).toEqual([]);
	});

	it("shows both blocks when they share no words", () => {
		const { gone, come } = changesOf("Milk and bread.", "Fold all sums.");
		expect(gone).toEqual(["Milk and bread."]);
		expect(come).toEqual(["Fold all sums."]);
	});

	it.each([
		["a task", "- [ ] Fold", "- [x] Fold"],
		["the level of a heading", "# Fold", "## Fold"],
		["bold words", "Fold sums", "Fold **sums**"],
	])("marks %s that changed its look", (_, before, after) => {
		const { gone, come } = changesOf(before, after);
		expect(gone).toHaveLength(1);
		expect(come).toHaveLength(1);
	});

	it("marks nothing in equal texts", () => {
		const text = "# Fold\n\n- one\n\n> two\n\n```\nthree\n```";
		const { gone, come, container } = changesOf(text, text);
		expect([...gone, ...come]).toEqual([]);
		expect(container).toHaveTextContent("Foldonetwothree");
	});
});

it("marks words in one line of Markdown", () => {
	const { container } = render(
		<InlineMarkdownDiff
			before="Run `poggle run` **now**"
			after="Run `poggle check` **now**"
		/>,
	);
	expect(words("deletion")).toEqual(["poggle run"]);
	expect(words("insertion")).toEqual(["poggle check"]);
	expect(screen.getByText("poggle check").closest("code")).not.toBeNull();
	expect(container.querySelector("p")).toBeNull();
});

function Steps() {
	const { count, position, step } = useChanges();
	return (
		<>
			<output>{`${position} of ${count}`}</output>
			<button type="button" onClick={() => step(1)}>
				Next
			</button>
			<button type="button" onClick={() => step(-1)}>
				Previous
			</button>
		</>
	);
}

describe("Changes", () => {
	// The text loads lazily. A cold import takes longer than a `findBy` wait.
	beforeAll(
		() => import("../../src/components/markdown/markdown-diff-content"),
	);

	const show = vi.fn<(this: Element) => void>();

	beforeEach(() => {
		show.mockClear();
		vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(show);
	});

	it("goes from change to change, in the order of the page", async () => {
		const user = userEvent.setup();
		const { container } = render(
			<Changes>
				<MarkdownDiff before="Fold sums" after="Fold products" />
				<InlineMarkdownDiff before="old line" after="new line" />
				<Steps />
			</Changes>,
		);
		await screen.findByText("products");
		const current = () =>
			[...container.querySelectorAll("[data-current]")].map(
				({ textContent }) => textContent,
			);
		const status = screen.getByRole("status");
		const [next, previous] = ["Next", "Previous"].map((name) =>
			screen.getByRole("button", { name }),
		) as [HTMLElement, HTMLElement];
		await user.click(next);
		await user.click(previous);
		const shownFirst = current();
		const first = status.textContent;
		await user.click(next);
		const shownSecond = current();
		expect(new Set([shownFirst, shownSecond])).toEqual(
			new Set([
				["old", "new"],
				["sums", "products"],
			]),
		);
		expect(new Set([first, status.textContent])).toEqual(
			new Set(["1 of 2", "2 of 2"]),
		);
		await user.click(next);
		expect(status).toHaveTextContent(first);
		expect(show).toHaveBeenCalled();
	});

	it("has nothing to go to in equal texts", async () => {
		const user = userEvent.setup();
		render(
			<Changes>
				<InlineMarkdownDiff before="same" after="same" />
				<Steps />
			</Changes>,
		);
		await user.click(screen.getByRole("button", { name: "Next" }));
		expect(screen.getByRole("status")).toHaveTextContent("0 of 0");
		expect(show).not.toHaveBeenCalled();
	});
});
