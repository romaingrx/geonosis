import { AnnotatedMarkdown } from "@geonosis/ui/components/markdown";
import {
	AnnotatedProse,
	Quotable,
	type TextNote,
	type TextQuote,
} from "@geonosis/ui/components/text-notes";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, type ReactNode, useRef, useState } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { markerTops } from "../../src/components/text-notes/marker-tops";
import { holdExitAnimations } from "../fixtures/overlays";

beforeEach(() => {
	// jsdom has no layout.
	Range.prototype.getBoundingClientRect = () => new DOMRect();
});

const note = (exact: string, prefix = "", suffix = ""): TextNote => ({
	key: prefix + exact,
	quote: { exact, prefix, suffix },
	beside: {
		label: `About ${exact}`,
		marker: "1",
		content: <button type="button">Resolve {exact}</button>,
	},
});

const SOURCE =
	"Ask the **server** now.\n\nThen ask the `server` again.\n\nDone.";

interface ShownProps {
	source?: string;
	notes: ReadonlyArray<TextNote>;
}

function Markdown({ source = SOURCE, notes }: ShownProps) {
	const [opened, setOpened] = useState<string | null>(null);
	const region = useRef<HTMLDivElement>(null);
	return (
		<AnnotatedMarkdown
			region={region}
			source={source}
			notes={notes}
			opened={opened}
			onOpenedChange={setOpened}
			renderHidden={(hidden) =>
				hidden.map(({ key, isLost }) => (
					<p key={key}>{`${key} is ${isLost ? "lost" : "settled"}`}</p>
				))
			}
		/>
	);
}

const marker = (words: string) =>
	screen.findByRole("button", { name: `About ${words}` });

const focused = () =>
	document.activeElement instanceof HTMLElement ? document.activeElement : null;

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
	it("marks the words through their layout, and moves none of them", async () => {
		const { container } = render(
			<Markdown notes={[note("the server again", "ask ", ".")]} />,
		);
		await marker("the server again");
		expect(marked()).toEqual(["the ", "server", " again"]);
		const text = container.querySelector(".markdown");
		expect(text?.children).toHaveLength(3);
		expect(text).toHaveTextContent(
			/^Ask the server now\.Then ask the server again\.Done\.$/,
		);
	});

	it("marks the words that were selected when they come twice", async () => {
		render(<Markdown notes={[note("server", "ask the ", " again")]} />);
		await marker("server");
		const [mark] = document.querySelectorAll("mark");
		expect(mark?.closest("code")).not.toBeNull();
		expect(marked()).toHaveLength(1);
	});

	it("marks inline code and links as a whole", async () => {
		const source = "Ask the `server` or [its long docs](https://example.com).";
		const notes = [note("erver or its", "Ask the s", " long"), note("docs")];
		render(<Markdown source={source} notes={notes} />);
		await marker("docs");
		expect(marked()).toEqual(["server", " or ", "its long docs"]);
		expect(screen.getAllByRole("link")).toHaveLength(1);
	});

	it.each(["marker", "words"])(
		"opens from its %s with a press and with a key",
		async (from) => {
			const user = userEvent.setup();
			render(<Markdown notes={[note("again")]} />);
			const button = await marker("again");
			const opener =
				from === "marker"
					? button
					: screen.getByRole("button", { name: "again" });
			await user.click(opener);
			expect(await screen.findByText("Resolve again")).toBeVisible();
			await user.keyboard("{Escape}");
			await waitFor(() => expect(opener).toHaveFocus());
			expect(screen.queryByText("Resolve again")).toBeNull();
			await user.keyboard("{Enter}");
			expect(await screen.findByText("Resolve again")).toBeVisible();
		},
	);

	it("has one stop for the keyboard on words in several blocks", async () => {
		render(<Markdown notes={[note("now.\nThen", " ", " ask")]} />);
		await marker("now.\nThen");
		expect(marked()).toEqual(["now.", "Then"]);
		expect(screen.getByRole("button", { name: "now." })).toBeVisible();
		expect(screen.queryByRole("button", { name: "Then" })).toBeNull();
		await userEvent.click(screen.getByText("Then", { selector: "mark" }));
		expect(await screen.findByRole("dialog")).toBeVisible();
	});

	it("keeps the focus in a note that opens while another one fades out", async () => {
		const { finish } = holdExitAnimations();
		render(<Markdown notes={[note("Then"), note("again")]} />);
		await userEvent.click(await marker("Then"));
		await screen.findByText("Resolve Then");
		const other = await marker("again");
		act(() => other.focus());
		await userEvent.keyboard("{Enter}");
		const next = await screen.findByRole("dialog", { name: "About again" });
		await waitFor(() => expect(next).toContainElement(focused()));
		finish();
		await waitFor(() => expect(screen.queryByText("Resolve Then")).toBeNull());
		expect(next).toContainElement(focused());
	});

	it("lets a selection start at the edge of its words", async () => {
		render(<Markdown notes={[note("ask the")]} />);
		// Chromium ends such a selection when the words take the focus.
		await userEvent.click(await screen.findByText("ask the"));
		await userEvent.keyboard("{Escape}");
		await waitFor(() =>
			expect(screen.getByRole("button", { name: "ask the" })).toHaveFocus(),
		);
		expect(screen.getByText("ask the")).not.toHaveAttribute("tabindex");
	});

	it("opens the inner one of two notes, and both from their markers", async () => {
		const notes = [note("Then ask the"), note("ask the")];
		render(<Markdown notes={notes} />);
		await userEvent.click(await screen.findByText("ask the"));
		expect(await screen.findByText("Resolve ask the")).toBeVisible();
		await userEvent.click(await marker("Then ask the"));
		expect(await screen.findByText("Resolve Then ask the")).toBeVisible();
		expect(screen.queryByText("Resolve ask the")).toBeNull();
	});

	it("leaves a link in its words to the link", async () => {
		const source = "Read [the docs](https://example.com).";
		render(<Markdown source={source} notes={[note("the docs")]} />);
		const only = await marker("the docs");
		await userEvent.click(screen.getByRole("link"));
		expect(screen.queryByRole("dialog")).toBeNull();
		// A narrow text hides the markers that it can do without.
		expect(only).not.toHaveClass("hidden");
	});

	it("leaves the other words where a person may have selected them", async () => {
		const { rerender } = render(<Markdown notes={[]} />);
		const last = await screen.findByText("Done.", { selector: "p" });
		rerender(<Markdown notes={[note("again")]} />);
		expect(screen.getByText("Done.")).toBe(last);
	});

	it("has no mark when its words are gone, or when it is settled", async () => {
		const settled = { ...note("again"), beside: null };
		render(<Markdown notes={[note("client"), settled]} />);
		expect(await screen.findByText("client is lost")).toBeVisible();
		expect(screen.getByText("again is settled")).toBeVisible();
		expect(marked()).toEqual([]);
	});
});

describe("markerTops", () => {
	it("keeps a marker in its line, and under the one before it", () => {
		const lines = [
			{ note: "third", middle: 200 },
			{ note: "first", middle: 12 },
			{ note: "second", middle: 12 },
		];
		expect([...markerTops(lines)]).toEqual([
			["first", 0],
			["second", 26],
			["third", 188],
		]);
	});
});

interface QuoteProps {
	quotes: TextQuote[];
	children: ReactNode;
}

const Quotes = ({ quotes, children }: QuoteProps) => (
	<Quotable
		label="Selected words"
		renderTools={(quote, clear) => (
			<button
				type="button"
				onClick={() => {
					quotes.push(quote);
					clear();
				}}
			>
				Comment
			</button>
		)}
	>
		{children}
	</Quotable>
);

function show() {
	const quotes: TextQuote[] = [];
	render(
		<Quotes quotes={quotes}>
			<p>One word.</p>
			<AnnotatedProse
				region={createRef()}
				source="A word, and a word"
				notes={[note("A word")]}
				opened={null}
				onOpenedChange={() => {}}
			/>
		</Quotes>,
	);
	return quotes;
}

describe("Quotable", () => {
	it("gives the selected words without the notes between them", async () => {
		const quotes = show();
		expect(screen.queryByRole("toolbar")).toBeNull();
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
			<Quotes quotes={quotes}>
				<Markdown source={source} notes={notes} />
			</Quotes>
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
			<Quotes quotes={quotes}>
				<p>{`🎉${around}word${around}🎉`}</p>
			</Quotes>,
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
		expect(screen.queryByRole("toolbar")).toBeNull();
		select(textIn(screen.getByText("Outside")), 0, inside, 3);
		expect(screen.queryByRole("toolbar")).toBeNull();
		select(inside, 0, inside, 3);
		expect(screen.getByRole("button", { name: "Comment" })).toBeVisible();
	});
});
