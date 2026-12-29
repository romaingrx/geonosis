import { Editor, type JSONContent } from "@tiptap/core";
import { marked } from "marked";
import { afterEach, describe, expect, it } from "vitest";
import { createMarkdownExtensions } from "../../src/components/markdown/schema";

const editors: Editor[] = [];

function createEditor(): Editor {
	const editor = new Editor({ extensions: createMarkdownExtensions() });
	editors.push(editor);
	return editor;
}

afterEach(() => {
	for (const editor of editors.splice(0)) editor.destroy();
});

function load(editor: Editor, markdown: string): JSONContent {
	editor.commands.setContent(markdown, { contentType: "markdown" });
	return editor.getJSON();
}

function save(editor: Editor, doc: JSONContent): string {
	editor.commands.setContent(doc);
	return editor.getMarkdown();
}

function paragraph(...content: JSONContent[]): JSONContent {
	return { type: "paragraph", content };
}

const text = (value: string): JSONContent => ({ type: "text", text: value });

const taskItem = (checked: boolean, ...content: JSONContent[]) => ({
	type: "taskItem",
	attrs: { checked },
	content: [paragraph(...content)],
});

/** Each character that is not a space, with its marks. */
function letters(doc: JSONContent): string[] {
	return (doc.content?.[0]?.content ?? []).flatMap((node) => {
		const marks = (node.marks ?? []).map(({ type }) => type).toSorted();
		return Array.from(
			(node.text ?? "").replaceAll(" ", ""),
			(letter) => letter + marks.join(","),
		);
	});
}

/** A list item whose first line is empty. */
function item(...content: JSONContent[]): JSONContent {
	return { type: "listItem", content: [{ type: "paragraph" }, ...content] };
}

describe("markdown schema", () => {
	it.each([
		"# Title\n\n## Section",
		"**bold** *italic* ~~strike~~ `code`",
		"- one\n- two\n\n1. first\n2. second",
		"- [ ] open\n- [x] done",
		"[Geonosis](https://example.com) and [mail](mailto:team@example.com)",
		"see https://example.com now",
		"````\na\n```\nb\n````",
		"> a quote",
		"```\nconst a = 1;\n```",
		"line one\nline two",
		"Tom & Jerry < 3",
		"<script>alert(1)</script>",
		'<img src=x onerror="alert(1)">',
		"| a | b |\n| - | - |\n| 1 | 2 |",
		"![photo](https://example.com/a.png)",
		"[r]: https://example.com",
		"Line one\nLine two\n---",
		"# Title #",
	])("keeps %j through a save", (markdown) => {
		const editor = createEditor();
		const first = load(editor, markdown);

		expect(() => editor.state.doc.check()).not.toThrow();
		expect(load(editor, save(editor, first))).toEqual(first);
	});

	it.each([
		["https://example.com/a_b_c"],
		["https://example.com/?a=1&b=2"],
		["https://example.com/*a*~b"],
		["https://example.com/foo_(bar)"],
		["https://example.com/a)b_c"],
		["HTTPS://example.com/a_b"],
		["www.example.com/a_b_c", "http://www.example.com/a_b_c"],
		["first_last@example.com", "mailto:first_last@example.com"],
	])(
		"keeps the address %s that a person types in a text",
		(address, href = address) => {
			const editor = createEditor();
			for (const type of ["paragraph", "heading"]) {
				const attrs = type === "heading" ? { attrs: { level: 1 } } : {};
				const doc: JSONContent = {
					type: "doc",
					content: [{ type, ...attrs, content: [text(`see ${address}, now`)] }],
				};

				const block = load(editor, save(editor, doc)).content?.[0];

				expect(block?.content).toMatchObject([
					text("see "),
					{ text: address, marks: [{ type: "link", attrs: { href } }] },
					text(", now"),
				]);
			}
		},
	);

	it.each([
		"https://example.com/foo_(bar)",
		"(https://example.com/foo_(bar))",
		"(see https://example.com/a_b).",
		"ftp://example.com/a_b_c",
		"https://example.com/a\\)",
		"a_b@c, www. and https:// alone",
	])("keeps the whole text %j through two saves", (typed) => {
		const editor = createEditor();
		const doc = { type: "doc", content: [paragraph(text(typed))] };

		const once = load(editor, save(editor, doc));
		load(editor, save(editor, once));

		expect(editor.getText()).toBe(typed);
	});

	it.each([
		["a long word", "a".repeat(100_000)],
		["an address with many brackets", `https://a.com/${")".repeat(20_000)}`],
	])("saves %s without a delay", (_, typed) => {
		const editor = createEditor();
		editor.commands.setContent({
			type: "doc",
			content: [paragraph(text(typed))],
		});

		const start = performance.now();
		editor.getMarkdown();

		expect(performance.now() - start).toBeLessThan(500);
	});

	const MARK_SETS = [
		[],
		["bold"],
		["italic"],
		["strike"],
		["bold", "italic"],
		["bold", "strike"],
		["italic", "strike"],
		["bold", "italic", "strike"],
	];
	it.each([
		["ab", "cd", "ef"],
		["ab ", "cd ", "ef"],
		["ab", " cd", " ef"],
		["ab:", "cd.", "ef"],
		["ab", "(cd)", "!ef"],
		["a*b", "<em>", "_f"],
	])("keeps each mix of marks on %j, %j, %j", (...texts) => {
		const editor = createEditor();
		for (const first of MARK_SETS)
			for (const second of MARK_SETS)
				for (const third of MARK_SETS) {
					const sets = [first, second, third];
					const doc = {
						type: "doc",
						content: [
							paragraph(
								...texts.map((value, index) => ({
									...text(value),
									marks: (sets[index] ?? []).map((type) => ({ type })),
								})),
							),
						],
					};
					const markdown = save(editor, doc);

					const after = load(editor, markdown);

					expect(letters(after), markdown).toEqual(letters(doc));
					expect(editor.getText(), markdown).toBe(texts.join(""));
				}
	});

	it.each([
		"The <em> tag closes with `</em>` here",
		"The <em> tag closes with \\</em> here",
		"Use <s> here, and ``</s>`` there",
	])("keeps the text of %j, whose closing tag is text", (markdown) => {
		const editor = createEditor();
		load(editor, markdown);
		const before = editor.getText();

		load(editor, editor.getMarkdown());

		expect(before).toMatch(/<(em|s)>.*<\/\1>/);
		expect(editor.getText()).toBe(before);
	});

	it("keeps code with a closing tag inside a mark", () => {
		const editor = createEditor();
		load(editor, "<em>a `</em>` b</em> c");

		expect(editor.getText()).toBe("a </em> b c");
	});

	it.each([
		"C. difficile is bad",
		"i. first",
		"b) c",
		"1. a\n\n   C. difficile",
	])("makes no lettered list of %j", (markdown) => {
		const editor = createEditor();
		load(editor, markdown);

		expect(editor.getMarkdown()).toBe(markdown);
		expect(editor.getText()).toContain(markdown.replace(/^[^]*\n\s*/, ""));
	});

	it("writes a pasted lettered list with numbers", () => {
		const editor = createEditor();
		editor.commands.setContent('<ol type="a"><li>one</li><li>two</li></ol>');

		expect(editor.getMarkdown()).toBe("1. one\n2. two");
	});

	it.each([
		["C. difficile", "<p>C. difficile</p>"],
		["1. one\n2. two", "<ol><li><p>one</p></li><li><p>two</p></li></ol>"],
	])("pastes the plain text %j", (plain, html) => {
		const editor = createEditor();
		const event = Object.assign(new Event("paste"), {
			clipboardData: {
				getData: (type: string) => (type === "text/plain" ? plain : ""),
			},
		});

		editor.view.pasteText(plain, event as ClipboardEvent);

		expect(editor.getHTML()).toContain(html);
	});

	it("keeps a code block that holds only a space entity", () => {
		const editor = createEditor();
		load(editor, "-\n  ```\n  &nbsp;\n  ```");

		expect(JSON.stringify(editor.getJSON())).toContain('"codeBlock"');
	});

	it("keeps the brackets of a numbered item", () => {
		const editor = createEditor();
		load(editor, "1. [ ] one\n\n2. [x] two");

		expect(editor.getText()).toContain("[ ] one");
		expect(editor.getText()).toContain("[x] two");
	});

	it.each(["bulletList", "orderedList"])(
		"keeps an item of a %s with an empty first line",
		(type) => {
			const editor = createEditor();
			const code = { type: "codeBlock", content: [text("C. a\n1. b")] };
			const before = {
				type: "doc",
				content: [{ type, content: [item(code), item()] }],
			};

			const after = load(editor, save(editor, before));

			editor.commands.setContent(before);
			expect(after).toEqual(editor.getJSON());
		},
	);

	it("keeps a link whose target has one bracket", () => {
		const editor = createEditor();
		const link = {
			type: "link",
			attrs: { href: "https://example.com/a(b", title: 'A "b"' },
		};
		const doc = {
			type: "doc",
			content: [paragraph({ ...text("here"), marks: [link] })],
		};

		expect(load(editor, save(editor, doc)).content?.[0]).toMatchObject({
			content: [{ text: "here", marks: [link] }],
		});
	});

	it.each(["# a", "1. a", "10) a", "- a", "+ a", "* a", "> a", "===", "---"])(
		"keeps a paragraph line that starts with %j",
		(line) => {
			const editor = createEditor();
			const doc: JSONContent = {
				type: "doc",
				content: [
					paragraph(text(line)),
					paragraph(text("first"), { type: "hardBreak" }, text(line)),
				],
			};

			expect(load(editor, save(editor, doc))).toEqual(doc);
		},
	);

	it.each([
		[
			"two line breaks in a row",
			[text("a"), { type: "hardBreak" }, { type: "hardBreak" }, text("b")],
		],
		["a line break first", [{ type: "hardBreak" }, text("b")]],
	])("keeps %s through a save", (_, content) => {
		const editor = createEditor();
		const doc = { type: "doc", content: [paragraph(...content)] };

		expect(load(editor, save(editor, doc))).toEqual(doc);
	});

	it.each(["C #", "#", "No 1 ##"])(
		"keeps the heading text %j through a save",
		(value) => {
			const editor = createEditor();
			const doc = {
				type: "doc",
				content: [
					{ type: "heading", attrs: { level: 1 }, content: [text(value)] },
				],
			};

			expect(load(editor, save(editor, doc))).toEqual(doc);
		},
	);

	it("joins the lines of a task item with a space", () => {
		const editor = createEditor();
		const doc = {
			type: "doc",
			content: [
				{
					type: "taskList",
					content: [
						taskItem(false, text("a"), { type: "hardBreak" }, text("b")),
						taskItem(true, text("next")),
					],
				},
			],
		};

		expect(load(editor, save(editor, doc))).toEqual({
			type: "doc",
			content: [
				{
					type: "taskList",
					content: [taskItem(false, text("a b")), taskItem(true, text("next"))],
				},
			],
		});
	});

	it("drops a line break at the end of a paragraph", () => {
		const editor = createEditor();
		const doc = {
			type: "doc",
			content: [paragraph(text("a"), { type: "hardBreak" })],
		};

		expect(save(editor, doc)).toBe("a");
	});

	it("keeps the words of each line apart in a new heading", () => {
		const editor = createEditor();
		load(editor, "Call the group\nthen the client");

		editor.chain().selectAll().toggleHeading({ level: 1 }).run();

		expect(editor.getMarkdown()).toBe("# Call the group then the client");
	});

	it("keeps the words of each line apart after the `# ` shortcut", () => {
		const editor = createEditor();
		load(editor, "#Call the group\nthen the client");
		const { view } = editor;

		editor.commands.setTextSelection(2);
		view.someProp("handleTextInput", (handle) =>
			handle(view, 2, 2, " ", () => view.state.tr.insertText(" ", 2)),
		);

		expect(editor.getMarkdown()).toBe("# Call the group then the client");
	});

	it("keeps a line that starts with four spaces as a paragraph", () => {
		const editor = createEditor();
		const doc = { type: "doc", content: [paragraph(text("    code"))] };

		expect(load(editor, save(editor, doc))).toEqual({
			type: "doc",
			content: [paragraph(text("code"))],
		});
	});

	it("shows raw HTML as its source text", () => {
		const editor = createEditor();

		load(editor, "<script>alert(1)</script>");

		expect(editor.getText()).toBe("<script>alert(1)</script>");
		expect(editor.getHTML()).not.toContain("<script>");
	});

	it.each([
		["alignments", "| a | b | c |\n| :-- | :-: | --: |\n| 1 | 2 | 3 |"],
		[
			"marks and a link",
			"| **a** | [b](https://b.test) |\n| - | - |\n| ~~c~~ | *d* |",
		],
		[
			"a pipe in a text and in code",
			"| a \\| b | `c \\| d` |\n| - | - |\n| 1 | 2 |",
		],
		["a line break", "| a | b |\n| - | - |\n| one<br>two | `<br>` |"],
		["empty cells", "| a |  |\n| - | - |\n|  | 2 |"],
		["a list marker", "| a |\n| - |\n| - 1 |"],
		["text around it", "before\n\n| a |\n| - |\n| 1 |\n\nafter"],
	])("keeps a table with %s through a save", (_, markdown) => {
		const editor = createEditor();
		const first = load(editor, markdown);

		expect(JSON.stringify(first)).toContain('"table"');
		expect(() => editor.state.doc.check()).not.toThrow();
		expect(load(editor, save(editor, first))).toEqual(first);
	});

	it("reads a line break of a table cell", () => {
		const editor = createEditor();
		load(editor, "| a |\n| - |\n| one<br>two |");

		expect(editor.getHTML()).toContain("one<br>two");
		expect(editor.getMarkdown()).toContain("| one<br>two |");
	});

	it("keeps a pasted table that Markdown cannot hold", () => {
		const editor = createEditor();
		editor.commands.setContent(
			'<table><tr><td colspan="2">a</td></tr><tr><th>b</th><td>c</td></tr></table>',
		);
		const pasted = editor.getJSON();

		expect(editor.getHTML()).not.toContain("colspan");
		expect(editor.getText().trim().split(/\s+/)).toEqual(["a", "b", "c"]);
		expect(load(editor, editor.getMarkdown())).toEqual(pasted);
	});

	it("keeps the alignment of a column in a new row and a new header", () => {
		const editor = createEditor();
		load(editor, "| a |\n| --: |\n| 1 |");

		editor.commands.setTextSelection(4);
		editor.commands.addRowAfter();
		editor.commands.deleteRow();

		expect(editor.getHTML().match(/text-align: right/g)).toHaveLength(2);
		expect(editor.getMarkdown()).toContain("--:");
	});

	it("makes the next row the header when a person deletes the first one", () => {
		const editor = createEditor();
		load(editor, "| a |\n| - |\n| 1 |\n| 2 |");

		editor.chain().setTextSelection(4).deleteRow().run();

		expect(editor.getMarkdown()).toBe("| 1   |\n| --- |\n| 2   |");
	});

	it.each([
		["a second paragraph", "- [ ] a\n\n  b\n- [x] c", ["a", "b", "c"]],
		["a code block", "- [ ] a\n\n  ```\n  b\n  ```\n- [x] c", ["a", "b", "c"]],
		[
			"a nested list",
			"- [ ] a\n  - [x] b\n    - c\n- [ ] d",
			["a", "b", "c", "d"],
		],
		["a plain item before it", "- a\n- [x] b\n\n  c", ["a", "b", "c"]],
	])("keeps a task with %s", (_, markdown, texts) => {
		const editor = createEditor();

		const doc = load(editor, markdown);

		expect(editor.getText().trim().split(/\s+/)).toEqual(texts);
		expect(load(editor, save(editor, doc))).toEqual(doc);
	});

	it.each([true, false])(
		"keeps a task without a text and its subtask, checked: %s",
		(checked) => {
			const editor = createEditor();
			const subtasks = {
				type: "taskList",
				content: [taskItem(true, text("b"))],
			};
			const task = {
				type: "taskItem",
				attrs: { checked },
				content: [{ type: "paragraph" }, subtasks],
			};
			const doc = {
				type: "doc",
				content: [{ type: "taskList", content: [task] }],
			};

			expect(load(editor, save(editor, doc))).toEqual(doc);
			expect(load(editor, `- [${checked ? "x" : " "}] \n  - [x] b`)).toEqual(
				doc,
			);
		},
	);

	it.each(["- ", "1. ", "- [ ] "])(
		"reads the marks of a line after a code block in a %j item",
		(marker) => {
			const editor = createEditor();
			const indent = marker === "1. " ? "   " : "  ";

			load(
				editor,
				`${marker}a\n${indent}\`\`\`\n${indent}x\n${indent}\`\`\`\n${indent}then **b** &lt;c`,
			);

			expect(editor.getHTML()).toContain(
				"<p>then <strong>b</strong> &lt;c</p>",
			);
		},
	);

	it("keeps a quote that holds only a checkbox mark", () => {
		const editor = createEditor();

		load(editor, "- > [x]");

		expect(editor.getHTML()).toContain("<blockquote><p>[x]</p></blockquote>");
	});

	it("gives a task list its own node", () => {
		const editor = createEditor();

		const doc = load(editor, "- [x] done");

		expect(doc.content?.[0]?.type).toBe("taskList");
	});

	it.each(["[x](javascript:alert(1))", "[x](//evil.example/p)", "[x](page)"])(
		"gives no link for %j",
		(markdown) => {
			const editor = createEditor();

			load(editor, markdown);

			expect(editor.getHTML()).not.toContain("<a");
			expect(editor.getText()).toBe(markdown);
		},
	);

	it("opens a link in a new tab without a referrer", () => {
		const editor = createEditor();

		load(editor, "[Geonosis](https://example.com)");

		expect(editor.getHTML()).toContain(
			'<a target="_blank" rel="noopener noreferrer nofollow" href="https://example.com">',
		);
	});

	it("does not accept a hard break in a heading", () => {
		const { schema } = createEditor();
		const { heading, hardBreak } = schema.nodes;
		if (!heading || !hardBreak) throw new Error("The schema has no heading.");

		expect(heading.contentMatch.matchType(hardBreak)).toBeNull();
	});

	it("does not change the parser of another editor", () => {
		const first = createEditor();
		const second = createEditor();

		expect(first.markdown?.instance).not.toBe(second.markdown?.instance);
		expect(marked.defaults.breaks).toBe(false);
		expect(load(first, "a\nb")).toEqual({
			type: "doc",
			content: [paragraph(text("a"), { type: "hardBreak" }, text("b"))],
		});
	});
});
