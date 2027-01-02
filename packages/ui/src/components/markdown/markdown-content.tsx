import type { Extensions, JSONContent } from "@tiptap/core";
import type { Mark, Node } from "@tiptap/pm/model";
import { renderToReactElement } from "@tiptap/static-renderer/pm/react";
import { createElement, type ReactNode, useMemo } from "react";
import { CodeBlock } from "../code";
import { useHeadingLevel } from "../heading";
import { createMarkdownManager, markdownSchema } from "./schema";

interface RenderedNodeProps {
	node: Node;
	children?: ReactNode;
}

interface RenderedMarkProps {
	mark: Mark;
	children?: ReactNode;
}

/** An editor gives an empty paragraph the height of a line. */
function ParagraphNode({ node, children }: RenderedNodeProps) {
	return <p>{node.childCount === 0 ? <br /> : children}</p>;
}

/** TipTap renders a checkbox that a person can press. This one only shows
 *  the state of the task, and the task names it. */
function TaskItemNode({ node, children }: RenderedNodeProps) {
	const checked = node.attrs["checked"] === true;
	return (
		<li data-type="taskItem" data-checked={checked}>
			<span>
				<input
					type="checkbox"
					checked={checked}
					aria-label={node.firstChild?.textContent}
					disabled
					readOnly
				/>
			</span>
			<div>{children}</div>
		</li>
	);
}

function CodeBlockNode({ node }: RenderedNodeProps) {
	const language: unknown = node.attrs["language"];
	return (
		<CodeBlock
			code={node.textContent}
			language={typeof language === "string" ? language : null}
		/>
	);
}

/** Looks as in the editor, and ranks under the heading before the text. */
function HeadingNode({ node, children }: RenderedNodeProps) {
	const first = useHeadingLevel();
	const level = Number(node.attrs["level"]);
	return createElement(
		// oxlint-disable-next-line composition/no-raw-typography -- the editor has the same element, and `styles/markdown.css` gives both one look.
		`h${level}`,
		{ "aria-level": Math.min(first + level - 1, 6) },
		children,
	);
}

const NODES = {
	heading: HeadingNode,
	paragraph: ParagraphNode,
	taskItem: TaskItemNode,
	codeBlock: CodeBlockNode,
};

const manager = createMarkdownManager();

export const readMarkdown = (source: string) => manager.parse(source);

/** What a document can have that a Markdown text does not. */
export interface Additions {
	extensions: Extensions;
	nodes?: Record<string, (props: RenderedNodeProps) => ReactNode>;
	marks?: Record<string, (props: RenderedMarkProps) => ReactNode>;
}

/** Shows a document with the schema of the editor. */
export const renderMarkdown = (content: JSONContent, additions?: Additions) =>
	renderToReactElement({
		content,
		extensions: [...markdownSchema, ...(additions?.extensions ?? [])],
		options: {
			nodeMapping: { ...NODES, ...additions?.nodes },
			markMapping: { ...additions?.marks },
		},
	});

/** The document of a Markdown text, with the schema of the editor. */
export function MarkdownContent({ source }: { source: string }) {
	return useMemo(() => renderMarkdown(readMarkdown(source)), [source]);
}
