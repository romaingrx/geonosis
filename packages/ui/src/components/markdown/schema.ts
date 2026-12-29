import {
	type Extensions,
	InputRule,
	type JSONContent,
	type MarkdownParseHelpers,
	type MarkdownToken,
	type MarkdownTokenizer,
	mergeAttributes,
} from "@tiptap/core";
import { CodeBlock } from "@tiptap/extension-code-block";
import { Heading } from "@tiptap/extension-heading";
import { Link } from "@tiptap/extension-link";
import {
	BulletList,
	ListItem,
	OrderedList,
	TaskItem,
	TaskList,
} from "@tiptap/extension-list";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Markdown, MarkdownManager } from "@tiptap/markdown";
import { Plugin, type Transaction } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import type { marked, Tokens } from "marked";
import { ShiftEnterHardBreak } from "../../lib/hard-break";
import { isAllowedHref } from "../../lib/link-href";
import { CODE_BLOCK_CLASS, languageClass } from "../code";
import { withMarkTags } from "./mark-tags";
import {
	checkboxAsText,
	createMarked,
	isBlankLine,
	splitTasks,
	withoutCheckbox,
} from "./marked";
import { markdownTable } from "./table";
import { tokenString } from "./token-string";

/**
 * CommonMark drops the leading whitespace of a paragraph line, and reads
 * some line starts as a block. The line keeps its text only when the
 * serializer drops that whitespace and escapes the marker.
 */
function escapeLineStart(line: string): string {
	return line
		.replace(/^[ \t]+/, "")
		.replace(/^([#+=-])/, "\\$1")
		.replace(/^(\d{1,9})([.)])/, "$1\\$2");
}

/**
 * GFM reads a web or mail address in a text as a link, and keeps an escape in
 * it as a part of the address. A link mark stores the address apart from its
 * text, so the escapes stay out of it. A mail address starts at a word start,
 * so a long word costs one try and not one for each letter.
 */
const ADDRESS =
	/(?:https?:\/\/|www\.)[^\s<]*[^\s<?!.,:;*_'"~(]|(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z\d]+/gi;

/** The address without a final `)` that closes a bracket of the sentence. */
function trimAddress(match: string): string {
	let unopened = match.split(")").length - match.split("(").length;
	let end = match.length;
	while (unopened > 0 && match[end - 1] === ")") {
		unopened -= 1;
		end -= 1;
		while (/[?!.,:;*_'"~]/.test(match[end - 1] ?? "")) end -= 1;
	}
	return match.slice(0, end);
}

function addressHref(address: string): string {
	if (/^https?:/i.test(address)) return address;
	return /^www\./i.test(address) ? `http://${address}` : `mailto:${address}`;
}

function linkAddresses(node: JSONContent): JSONContent {
	return {
		...node,
		content: node.content?.flatMap((child) => {
			const { text, marks = [] } = child;
			if (
				text === undefined ||
				marks.some(({ type }) => type === "link" || type === "code")
			)
				return [child];
			const parts: JSONContent[] = [];
			let end = 0;
			for (const { 0: match, index } of text.matchAll(ADDRESS)) {
				const address = trimAddress(match);
				const href = addressHref(address);
				if (!isAllowedHref(href)) continue;
				if (index > end) parts.push({ ...child, text: text.slice(end, index) });
				const link = { type: "link", attrs: { href } };
				parts.push({ ...child, text: address, marks: [...marks, link] });
				end = index + address.length;
			}
			if (end < text.length) parts.push({ ...child, text: text.slice(end) });
			return parts;
		}),
	};
}

const renderParagraph = Paragraph.config.renderMarkdown;

const SafeParagraph = Paragraph.extend({
	renderMarkdown(node, helpers, context) {
		const markdown =
			renderParagraph?.call(
				this,
				linkAddresses(node),
				withMarkTags(helpers),
				context,
			) ?? "";
		return (
			markdown
				.split("\n")
				.map((line) => escapeLineStart(line))
				.join("\n")
				// A line break at the end of a paragraph would parse as a literal `\`.
				.replace(/(\\\n)+$/, "")
		);
	},
});

// Two trailing spaces break the line too, but a line of spaces alone is blank.
const BackslashHardBreak = ShiftEnterHardBreak.extend({
	renderMarkdown: (node) => (node.attrs?.["inline"] === true ? "<br>" : "\\\n"),
});

/** Replaces each hard break in the textblocks of a range with a space. */
function joinLines(tr: Transaction, from: number, to: number): void {
	tr.doc.nodesBetween(from, to, (node, pos) => {
		if (node.type.name === "hardBreak") tr.insertText(" ", pos, pos + 1);
	});
}

function joinSelectedLines(tr: Transaction): void {
	const { $from, $to } = tr.selection;
	joinLines(tr, $from.start(), $to.end());
}

const renderHeading = Heading.config.renderMarkdown;

/**
 * An ATX heading holds one line, so the schema refuses a hard break in a
 * heading. A change to a heading keeps the words of each line apart.
 */
const SingleLineHeading = Heading.extend({
	content: "text*",

	parseMarkdown(token, helpers) {
		const content = helpers
			.parseInline(token.tokens ?? [])
			.map((node) =>
				node.type === "hardBreak" ? helpers.createTextNode(" ") : node,
			);
		return helpers.createNode("heading", { level: token.depth }, content);
	},

	renderMarkdown(node, helpers, context) {
		const markdown =
			renderHeading?.call(
				this,
				linkAddresses(node),
				withMarkTags(helpers),
				context,
			) ?? "";
		// A final run of `#` after a space closes an ATX heading. It is not text.
		return markdown.replace(/(\s)(#+\s*)$/, "$1\\$2");
	},

	addCommands() {
		return {
			setHeading:
				(attributes) =>
				({ tr, commands }) => {
					if (!this.options.levels.includes(attributes.level)) return false;
					joinSelectedLines(tr);
					return commands.setNode(this.name, attributes);
				},
			toggleHeading:
				(attributes) =>
				({ tr, commands }) => {
					if (!this.options.levels.includes(attributes.level)) return false;
					joinSelectedLines(tr);
					return commands.toggleNode(this.name, "paragraph", attributes);
				},
		};
	},

	addInputRules() {
		return (this.parent?.() ?? []).map(
			(rule) =>
				new InputRule({
					find: rule.find,
					handler: (props) => {
						const $start = props.state.doc.resolve(props.range.from);
						joinLines(props.state.tr, $start.start(), $start.end());
						return rule.handler(props);
					},
				}),
		);
	},
});

/** Skips a tokenizer of TipTap, so `marked` reads the block. */
function skipTokenizer(name: string): MarkdownTokenizer {
	return { name, level: "block", start: () => -1, tokenize: () => undefined };
}

/**
 * Markdown has no lettered list. TipTap reads and pastes "C. difficile" as an
 * item C, so `marked` reads the lists, and a list has no letters.
 */
const NumberedList = OrderedList.extend({
	markdownTokenizer: skipTokenizer("orderedList"),

	addAttributes() {
		return {
			...this.parent?.(),
			type: { default: null, parseHTML: () => null },
		};
	},

	parseMarkdown(token, helpers) {
		if (!token["ordered"]) return [];
		const items = (token.items ?? []).map((item) =>
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the lexer of marked makes each item of a list.
			checkboxAsText(item as Tokens.ListItem),
		);
		const start = Number(token["start"] ?? 1);
		return helpers.createNode(
			"orderedList",
			{ start },
			helpers.parseChildren(items),
		);
	},

	addProseMirrorPlugins() {
		return (this.parent?.() ?? []).map(
			(plugin) =>
				new Plugin({
					props: {
						handlePaste(...args) {
							const text = args[1].clipboardData?.getData("text/plain");
							if (/^\s*[a-z]/i.test(text ?? "")) return false;
							return plugin.props.handlePaste?.apply(plugin, args);
						},
					},
				}),
		);
	},
});

/** In a tight item, each line of text is a `text` block. TipTap reads the
 *  marks of the first one only. */
function asParagraph(block: MarkdownToken): MarkdownToken {
	return block.type === "text" ? { ...block, type: "paragraph" } : block;
}

const parseListItem = ListItem.config.parseMarkdown;
const renderListItem = ListItem.config.renderMarkdown;

/** An empty first line would end the item, so it holds `&nbsp;`. TipTap
 *  writes it only at the levels below the first one. */
const FilledListItem = ListItem.extend({
	parseMarkdown(token, helpers) {
		const [first, ...rest] = (token.tokens ?? []).map((block) =>
			asParagraph(block),
		);
		const isEmpty = first && isBlankLine(first);
		const item = isEmpty
			? { ...token, tokens: [{ type: "paragraph", tokens: [] }, ...rest] }
			: { ...token, tokens: first ? [first, ...rest] : [] };
		return parseListItem?.call(this, item, helpers) ?? [];
	},

	renderMarkdown(node, helpers, context) {
		const level = Math.max(2, context.level);
		return (
			renderListItem?.call(this, node, helpers, { ...context, level }) ?? ""
		);
	},
});

function parseTask(
	item: Tokens.ListItem,
	helpers: MarkdownParseHelpers,
): JSONContent {
	const [parsed] = helpers.parseChildren([withoutCheckbox(item)]);
	return helpers.createNode(
		"taskItem",
		{ checked: item.checked === true },
		parsed?.content ?? [],
	);
}

/** Markdown has one list for bullets and tasks. The document has two. */
const MixedList = BulletList.extend({
	parseMarkdown(token, helpers) {
		if (token["ordered"]) return [];
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the lexer of marked makes each item of a list.
		const items = (token.items ?? []) as Tokens.ListItem[];
		return splitTasks(items).map((list) =>
			list.isTaskList
				? helpers.createNode(
						"taskList",
						{},
						list.items.map((item) => parseTask(item, helpers)),
					)
				: helpers.createNode(
						"bulletList",
						{},
						helpers.parseChildren(list.items),
					),
		);
	},
});

/** The tokenizer of TipTap drops each block of a task after its first line.
 *  `MixedList` parses the tasks, from the token that `marked` gives a list. */
const MarkedTaskList = TaskList.extend({
	markdownTokenName: "list",
	markdownTokenizer: skipTokenizer("taskList"),
	parseMarkdown: () => [],
});

const renderTaskItem = TaskItem.config.renderMarkdown;

/** A task stays on one line, so a list of tasks reads as one. */
const SingleLineTaskItem = TaskItem.extend({
	renderMarkdown(node, helpers, context) {
		const [first, ...rest]: JSONContent[] = node.content ?? [];
		const line = first && {
			...first,
			content: first.content?.map((child) =>
				child.type === "hardBreak" ? { type: "text", text: " " } : child,
			),
		};
		const content = line ? [line, ...rest] : rest;
		const markdown =
			renderTaskItem?.call(this, { ...node, content }, helpers, context) ?? "";
		// An empty first line before another block would end the task.
		return markdown.replace(/^(- \[[ x]\]) *(?=\n)/, "$1 &nbsp;");
	},
});

const SafeCodeBlock = CodeBlock.extend({
	renderHTML({ node, HTMLAttributes }) {
		const language: unknown = node.attrs["language"];
		const className =
			typeof language === "string" ? languageClass(language) : undefined;
		return [
			"pre",
			mergeAttributes(this.options.HTMLAttributes, HTMLAttributes),
			["code", { class: className }, 0],
		];
	},

	/** The fence is longer than each run of backticks in the code. */
	renderMarkdown(node, helpers) {
		const code = helpers.renderChildren(node.content ?? []);
		const runs = code.match(/`+/g) ?? [];
		const fence = "`".repeat(Math.max(3, ...runs.map((run) => run.length + 1)));
		const language: unknown = node.attrs?.["language"];
		const info = typeof language === "string" ? language : "";
		return [`${fence}${info}`, code, fence].join("\n");
	},
}).configure({ HTMLAttributes: { class: CODE_BLOCK_CLASS } });

function linkAttributes(node: JSONContent): { href?: string; title?: string } {
	const href: unknown = node.attrs?.["href"];
	const title: unknown = node.attrs?.["title"];
	return {
		...(typeof href === "string" && { href }),
		...(typeof title === "string" && { title }),
	};
}

const SafeLink = Link.extend({
	renderMarkdown(node, helpers) {
		const { href = "", title } = linkAttributes(node);
		const label = helpers.renderChildren(node.content ?? []);
		// An unbalanced bracket would end a target that has no `<` and `>`.
		const target = /[()\s\\]/.test(href)
			? `<${href.replaceAll("\\", "\\\\").replaceAll("<", "%3C").replaceAll(">", "%3E")}>`
			: href;
		const suffix = title ? ` "${title.replaceAll(/["\\]/g, "\\$&")}"` : "";
		return `[${label}](${target}${suffix})`;
	},

	parseMarkdown(token, helpers) {
		const href = tokenString(token, "href");
		if (href === undefined || !isAllowedHref(href)) {
			return helpers.createTextNode(token.raw ?? "");
		}
		return helpers.applyMark("link", helpers.parseInline(token.tokens ?? []), {
			href,
			title: tokenString(token, "title") ?? null,
		});
	},
}).configure({
	openOnClick: false,
	isAllowedUri: isAllowedHref,
});

/** The nodes and marks of a Markdown text, for the editor and the view. */
export const markdownSchema: Extensions = [
	StarterKit.configure({
		bulletList: false,
		codeBlock: false,
		heading: false,
		paragraph: false,
		hardBreak: false,
		link: false,
		listItem: false,
		orderedList: false,
		underline: false,
		trailingNode: false,
	}),
	SafeCodeBlock,
	SafeParagraph,
	SingleLineHeading,
	BackslashHardBreak,
	SafeLink,
	FilledListItem,
	NumberedList,
	MixedList,
	MarkedTaskList,
	SingleLineTaskItem.configure({ nested: true }),
	...markdownTable,
];

/** Each parser needs its own `Marked`: TipTap mutates its instance. */
function createParser(): typeof marked {
	// oxlint-disable-next-line assertions/no-escape-assertion, typescript/no-unsafe-type-assertion -- @tiptap/markdown types the option as the global marked, but it calls only the members of a Marked instance.
	return createMarked() as unknown as typeof marked;
}

/** Reads a Markdown text into a document without an editor. */
export function createMarkdownManager(): MarkdownManager {
	return new MarkdownManager({
		marked: createParser(),
		extensions: markdownSchema,
	});
}

export function createMarkdownExtensions(): Extensions {
	return [...markdownSchema, Markdown.configure({ marked: createParser() })];
}
