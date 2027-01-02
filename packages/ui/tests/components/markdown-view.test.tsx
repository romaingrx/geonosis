import { MarkdownView } from "@geonosis/ui/components/markdown";
import { render, screen } from "@testing-library/react";
import { decodeHtmlEntities, Editor } from "@tiptap/core";
import { describe, expect, it, vi } from "vitest";
import { MarkdownContent } from "../../src/components/markdown/markdown-content";
import { decodeEntities } from "../../src/components/markdown/marked";
import { createMarkdownExtensions } from "../../src/components/markdown/schema";

const paragraph = (text: string) => ({
	type: "paragraph",
	content: [{ type: "text", text }],
});

describe("MarkdownContent", () => {
	it("renders formatted text synchronously without an editor", () => {
		render(
			<MarkdownContent
				source={"Call **Dupont**\nthen *the group* with ~~old~~ `code`"}
			/>,
		);

		expect(screen.getByText("Dupont").tagName).toBe("STRONG");
		expect(screen.getByText("the group").tagName).toBe("EM");
		expect(screen.getByText("old").tagName).toBe("S");
		expect(screen.getByText("code").tagName).toBe("CODE");
		expect(document.querySelector("br")).not.toBeNull();
		expect(document.querySelector(".ProseMirror")).toBeNull();
	});

	it("hides no cell of a table and no word of a fence", () => {
		render(
			<MarkdownContent
				source={
					"| a |\n| --- |\n| b | and more |\n\n```js and this\nconst x = 1;\n```"
				}
			/>,
		);

		expect(screen.getByText(/and more/)).toBeVisible();
		expect(screen.getByText("const x = 1;").closest("pre")).toHaveAttribute(
			"data-info",
			"js and this",
		);
	});

	it("keeps a table with an escaped bar in a cell", () => {
		render(<MarkdownContent source={"| a |\n| --- |\n| b \\| c |"} />);

		expect(screen.getByRole("cell")).toHaveTextContent("b | c");
	});

	it("renders headings, blockquotes, code blocks, and task lists", () => {
		const source = [
			"# Heading one",
			"",
			"> Quoted note",
			"",
			"```",
			"const x = 1;",
			"```",
			"",
			"- [x] Done item",
			"- [ ] Open item",
		].join("\n");
		render(<MarkdownContent source={source} />);

		expect(
			screen.getByRole("heading", { level: 2, name: "Heading one" }),
		).toBeInTheDocument();
		expect(
			screen.getByText("Quoted note").closest("blockquote"),
		).not.toBeNull();
		expect(screen.getByText("const x = 1;").closest("pre")).not.toBeNull();
		const checkboxes = screen.getAllByRole("checkbox");
		expect(checkboxes).toHaveLength(2);
		expect(checkboxes[0]).toBeChecked();
		expect(checkboxes[1]).not.toBeChecked();
	});

	it("shows the characters and the blank lines that the editor writes as entities", () => {
		const editor = new Editor({ extensions: createMarkdownExtensions() });
		const text = "Dupont & Fils, < 5 km, > 3 h, &lt;";
		editor.commands.setContent({
			type: "doc",
			content: [
				paragraph(text),
				{ type: "paragraph" },
				paragraph("b"),
				{ type: "paragraph" },
				{ type: "paragraph" },
				{
					type: "codeBlock",
					content: [{ type: "text", text: "a &amp; b" }],
				},
			],
		});
		const markdown = editor.getMarkdown();
		editor.commands.setContent(markdown, { contentType: "markdown" });
		const paragraphs = editor
			.getJSON()
			.content.filter((node) => node.type === "paragraph");
		editor.destroy();

		const { container } = render(<MarkdownContent source={markdown} />);

		expect(screen.getByText(text).tagName).toBe("P");
		expect(screen.queryByText("&nbsp;")).not.toBeInTheDocument();
		expect(screen.getByText("a &amp; b").tagName).toBe("CODE");
		expect(container.querySelectorAll("p")).toHaveLength(5);
		expect(paragraphs).toHaveLength(5);
	});

	it.each(["- a\n- &nbsp;", "1. &nbsp;\n   - b", "- &nbsp;\n\n  b"])(
		"shows the empty line of a list item in %j",
		(source) => {
			const { container } = render(<MarkdownContent source={source} />);

			expect(container.querySelector("li br")).toBeInTheDocument();
			expect(container).not.toHaveTextContent("nbsp");
		},
	);

	it.each([
		["a loose list", "- [ ] one\n\n- [x] two", 2, 0],
		["a mixed list", "- one\n- [x] two\n- three", 1, 2],
	])("shows the tasks of %s as checkboxes", (_, source, tasks, items) => {
		const { container } = render(<MarkdownContent source={source} />);

		expect(screen.getAllByRole("checkbox")).toHaveLength(tasks);
		expect(container.querySelectorAll("ul:not([data-type]) > li")).toHaveLength(
			items,
		);
		expect(container).not.toHaveTextContent("[");
	});

	it("shows a task without a text as a checkbox", () => {
		const { container } = render(
			<MarkdownContent source={"- [ ] \n- [x] b"} />,
		);

		expect(screen.getAllByRole("checkbox")).toHaveLength(2);
		expect(container).not.toHaveTextContent("[");
	});

	it.each(["1. a\n2. [x] b", "1. a\n\n2. [x] b"])(
		"keeps the brackets of the numbered list %j in its text",
		(source) => {
			render(<MarkdownContent source={source} />);

			expect(screen.getAllByRole("listitem")[1]).toHaveTextContent(/^\[x\] b$/);
			expect(screen.queryByRole("checkbox")).toBeNull();
			const paragraphs = document.querySelectorAll("li:last-child p");
			expect(paragraphs.length).toBeLessThan(2);
		},
	);

	it("shows a mark that the editor writes with a tag", () => {
		render(<MarkdownContent source="ab:<strong>cd.</strong>ef <b>g</b>" />);

		expect(screen.getByText("cd.").tagName).toBe("STRONG");
		expect(screen.getByText(/<b>g<\/b>/)).toBeInTheDocument();
	});

	it("decodes entities as the editor does", () => {
		const c1Range = Array.from(
			{ length: 32 },
			(_, index) => `&#${128 + index};`,
		);
		const text = `&amp;lt; &lt;&gt;&quot;&amp; &#65;&#x42;&#X43; &#0; &#xD800; &#1114112; &nbsp; &copy; ${c1Range.join("")}`;

		expect(decodeEntities(text)).toBe(decodeHtmlEntities(text));
	});

	it.each(["[](https://a.test)", "[ ](https://a.test)"])(
		"keeps %j, a link without words, as text",
		(source) => {
			const { container } = render(<MarkdownContent source={source} />);
			expect(container).toHaveTextContent(source);
		},
	);

	it("shows an image in a link as the words of that link", () => {
		render(
			<MarkdownContent source="[![ci](https://a.test/x.png)](https://a.test/ci)" />,
		);
		expect(screen.getByRole("link")).toHaveAttribute(
			"href",
			"https://a.test/ci",
		);
	});

	it.each([
		["Which?&#917601; **now&#x200B;** &#65;", "Which?&#917601; now&#x200B; A"],
		["See <http://a.test/&#917601;>", "See http://a.test/&#917601;"],
		["See https://a.test/?q=&#917601;x", "See https://a.test/?q=&#917601;x"],
	])(
		"shows the invisible characters of %j, and the editor keeps them",
		(source, shown) => {
			const editor = new Editor({ extensions: createMarkdownExtensions() });
			editor.commands.setContent(source, { contentType: "markdown" });
			const saved = editor.getMarkdown();
			editor.destroy();

			for (const text of [source, saved]) {
				const { container } = render(<MarkdownContent source={text} />);
				expect(container).toHaveTextContent(shown);
			}
		},
	);

	it("opens allowed links in a new tab and keeps disallowed URLs as raw text", () => {
		render(
			<MarkdownContent source="Visit [Geonosis](https://example.com) and [bad](javascript:alert(1))" />,
		);

		const link = screen.getByRole("link", { name: "Geonosis" });
		expect(link).toHaveAttribute("href", "https://example.com");
		expect(link).toHaveAttribute("target", "_blank");
		expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow");
		expect(
			screen.getByText(/\[bad\]\(javascript:alert\(1\)\)/),
		).toBeInTheDocument();
	});

	it("shows raw HTML as text and loads nothing", () => {
		const source = "<img src=x onerror=alert(1)>";
		render(<MarkdownContent source={source} />);

		expect(screen.getByText(source)).toBeInTheDocument();
		expect(document.querySelector("img")).toBeNull();
	});

	it("shows a document as the editor does", () => {
		const source =
			"## One\n\ntwo **three**  \nfour\n\n- a\n- b\n\n  c\n\n3. d\n\n> e\n\n---";
		const editor = new Editor({ extensions: createMarkdownExtensions() });
		editor.commands.setContent(source, { contentType: "markdown" });
		const html = editor.getHTML();
		editor.destroy();

		const { container } = render(<MarkdownContent source={source} />);

		// Only the view stands in the outline of a page.
		for (const heading of container.querySelectorAll("h2"))
			heading.removeAttribute("aria-level");
		expect(container.innerHTML).toBe(html);
	});
});

/** The view as the first page load has it, without the code of its layout. */
const firstLoad = it.extend("View", async () => {
	vi.resetModules();
	const { MarkdownView: View } =
		await import("@geonosis/ui/components/markdown");
	return View;
});

describe("MarkdownView", () => {
	firstLoad("shows the words, then their layout", async ({ View }) => {
		render(<View source={"# Title\n\nSome **bold** text"} />);

		expect(screen.getByText("Title Some bold text")).toBeInTheDocument();
		expect(
			await screen.findByRole("heading", { name: "Title" }),
		).toBeInTheDocument();
		expect(screen.getByText("bold").tagName).toBe("STRONG");
	});

	it("falls back to <NoValue /> for an empty source", () => {
		const { container } = render(<MarkdownView source="" />);

		expect(container.textContent).toBe("—");
	});
});
