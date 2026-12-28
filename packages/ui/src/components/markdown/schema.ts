import { type Extensions, InputRule, type JSONContent } from "@tiptap/core";
import { Heading } from "@tiptap/extension-heading";
import { Link } from "@tiptap/extension-link";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Markdown } from "@tiptap/markdown";
import type { Transaction } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import type { marked } from "marked";
import { ShiftEnterHardBreak } from "../../lib/hard-break";
import { isAllowedHref } from "../../lib/link-href";
import { createMarked } from "./marked";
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

const renderParagraph = Paragraph.config.renderMarkdown;

const SafeParagraph = Paragraph.extend({
	renderMarkdown(node, helpers, context) {
		const markdown = renderParagraph?.call(this, node, helpers, context) ?? "";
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
	renderMarkdown: () => "\\\n",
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
		const markdown = renderHeading?.call(this, node, helpers, context) ?? "";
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

const renderTaskItem = TaskItem.config.renderMarkdown;

// The task list tokenizer reads one line for each item.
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
		return (
			renderTaskItem?.call(this, { ...node, content }, helpers, context) ?? ""
		);
	},
});

const SafeLink = Link.extend({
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

const markdownSchema: Extensions = [
	StarterKit.configure({
		heading: false,
		paragraph: false,
		hardBreak: false,
		link: false,
		underline: false,
		trailingNode: false,
	}),
	SafeParagraph,
	SingleLineHeading,
	BackslashHardBreak,
	SafeLink,
	TaskList,
	SingleLineTaskItem.configure({ nested: true }),
];

/** Each editor needs its own `Marked`: the extension mutates its instance. */
export function createMarkdownExtensions(): Extensions {
	return [
		...markdownSchema,
		// oxlint-disable-next-line assertions/no-escape-assertion, typescript/no-unsafe-type-assertion -- @tiptap/markdown types the option as the global marked, but it calls only the members of a Marked instance.
		Markdown.configure({ marked: createMarked() as unknown as typeof marked }),
	];
}
