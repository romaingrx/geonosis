import { AnnotatedMarkdown } from "@geonosis/ui/components/markdown";
import {
	AnnotatedProse,
	Quotable,
	type TextNote,
	type TextQuote,
} from "@geonosis/ui/components/text-notes";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

beforeEach(() => {
	// jsdom has no layout.
	Range.prototype.getBoundingClientRect = () => new DOMRect();
});

const note = (exact: string, prefix = "", suffix = "") => ({
	key: prefix + exact,
	quote: { exact, prefix, suffix },
	content: <span>A note</span>,
});

const marked = () =>
	[...document.querySelectorAll("mark")].map((one) => one.textContent);

function select(from: Node, start: number, to: Node, end: number) {
	act(() => {
		document.getSelection()?.setBaseAndExtent(from, start, to, end);
		document.dispatchEvent(new Event("selectionchange"));
	});
}

const textIn = (element: HTMLElement) => {
	if (!element.firstChild) throw new Error("it has no text");
	return element.firstChild;
};

describe("a note on some words of a Markdown text", () => {
	const SOURCE =
		"Ask the **server** now.\n\nThen ask the `server` again.\n\nDone.";

	const view = (notes: TextNote[]) => (
		<AnnotatedMarkdown source={SOURCE} notes={notes} />
	);

	it("marks the words through their layout, and stands under their paragraph", async () => {
		render(
			<AnnotatedMarkdown
				source={SOURCE}
				notes={[note("the server again", "ask ", ".")]}
			/>,
		);
		const content = await screen.findByText("A note");
		expect(marked()).toEqual(["the ", "server", " again"]);
		expect(screen.getByText("Done.")).toBeVisible();
		const order = content.compareDocumentPosition(screen.getByText("Done."));
		expect(order).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
		expect(content.closest(".markdown")).toBeNull();
	});

	it("marks the words that were selected when they come twice", async () => {
		const notes = [note("server", "ask the ", " again")];
		render(<AnnotatedMarkdown source={SOURCE} notes={notes} />);
		await screen.findByText("A note");
		const [mark] = document.querySelectorAll("mark");
		expect(mark?.closest("code")).not.toBeNull();
		expect(marked()).toHaveLength(1);
	});

	it("says which words each note is about", async () => {
		const notes = [note("again", "`server` "), note("Then ask")];
		render(<AnnotatedMarkdown source={SOURCE} notes={notes} />);
		await screen.findAllByText("A note");
		const words = [...document.querySelectorAll("q")];
		expect(words.map((one) => one.textContent)).toEqual(["Then ask", "again"]);
	});

	it("marks inline code and links as a whole", async () => {
		const source = "Ask the `server` or [its long docs](https://example.com).";
		const notes = [note("erver or its", "Ask the s", " long"), note("docs")];
		render(<AnnotatedMarkdown source={source} notes={notes} />);
		await screen.findAllByText("A note");
		expect(marked()).toEqual(["server", " or ", "its long docs"]);
		expect(screen.getAllByRole("link")).toHaveLength(1);
	});

	it("keeps what is under a paragraph when a note above comes and goes", async () => {
		const below = { ...note("again"), content: <input aria-label="Below" /> };
		const { rerender } = render(view([below]));
		const field = await screen.findByLabelText("Below");
		rerender(view([below, note("Ask")]));
		expect(screen.getByLabelText("Below")).toBe(field);
		rerender(view([below]));
		expect(screen.getByLabelText("Below")).toBe(field);
	});

	it("leaves the other words where a person may have selected them", async () => {
		const { rerender } = render(view([]));
		const last = await screen.findByText("Done.", { selector: "p" });
		rerender(view([]));
		expect(screen.getByText("Done.")).toBe(last);
	});

	it("stands under the text with its words when they are gone", async () => {
		render(<AnnotatedMarkdown source={SOURCE} notes={[note("client")]} />);
		expect(await screen.findByText("client")).toBeVisible();
		expect(marked()).toEqual([]);
	});
});

function show() {
	const quotes: TextQuote[] = [];
	render(
		<Quotable action="Comment" onQuote={(quote) => quotes.push(quote)}>
			<p>One word.</p>
			<AnnotatedProse source="A word, and a word" notes={[note("A word")]} />
		</Quotable>,
	);
	return quotes;
}

describe("Quotable", () => {
	it("gives the selected words without the notes between them", async () => {
		const quotes = show();
		expect(screen.queryByRole("button")).toBeNull();
		const rest = screen.getByText("A word", { selector: "mark" }).nextSibling;
		if (!rest) throw new Error("the text ends at the mark");
		select(rest, 7, rest, 12);
		await userEvent.click(screen.getByRole("button", { name: "Comment" }));
		expect(quotes).toEqual([
			{ exact: "word", prefix: "One word.\nA word, and a ", suffix: "" },
		]);
		expect(document.getSelection()?.isCollapsed).not.toBe(false);
	});

	it("starts a line where the page does, and is found again", async () => {
		const quotes: TextQuote[] = [];
		const source = "- Add a command\n- Check `it`\n\nFirst  \nsecond";
		const text = (notes: TextNote[]) => (
			<Quotable action="Comment" onQuote={(quote) => quotes.push(quote)}>
				<AnnotatedMarkdown source={source} notes={notes} />
			</Quotable>
		);
		const { rerender } = render(text([]));
		await screen.findByText("it", { selector: "code" });
		const last = screen.getByText(/second/).lastChild;
		if (!last) throw new Error("it has no text");
		select(textIn(screen.getByText("Add a command")), 4, last, 6);
		await userEvent.click(screen.getByRole("button", { name: "Comment" }));
		const exact = "a command\nCheck it\nFirst\nsecond";
		expect(quotes).toEqual([{ exact, prefix: "Add ", suffix: "" }]);
		rerender(text([note(exact)]));
		expect(marked()).toEqual(["a command", "Check ", "it", "First", "second"]);
	});

	it("never cuts an emoji in two", async () => {
		const quotes: TextQuote[] = [];
		const around = "x".repeat(31);
		render(
			<Quotable action="Comment" onQuote={(quote) => quotes.push(quote)}>
				<p>{`🎉${around}word${around}🎉`}</p>
			</Quotable>,
		);
		const text = textIn(screen.getByText(/word/));
		select(text, 33, text, 37);
		await userEvent.click(screen.getByRole("button", { name: "Comment" }));
		expect(quotes).toEqual([{ exact: "word", prefix: around, suffix: around }]);
	});

	it("needs words, all of them in the text", () => {
		render(<p>Outside</p>);
		show();
		const inside = textIn(screen.getByText("One word."));
		select(inside, 3, inside, 4);
		expect(screen.queryByRole("button")).toBeNull();
		select(textIn(screen.getByText("Outside")), 0, inside, 3);
		expect(screen.queryByRole("button")).toBeNull();
		select(inside, 0, inside, 3);
		expect(screen.getByRole("button", { name: "Comment" })).toBeVisible();
	});
});
