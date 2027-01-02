import { type JSONContent, Mark } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { renderToReactElement } from "@tiptap/static-renderer/pm/react";
import { type ReactNode, useMemo } from "react";
import { CodeBlock } from "../code";
import { NotedWords } from "../text-notes";
import { NOTED_MARK } from "./annotate-document";
import { createMarkdownManager, markdownSchema } from "./schema";

interface RenderedNodeProps {
	node: Node;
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

const NODES = {
	paragraph: ParagraphNode,
	taskItem: TaskItemNode,
	codeBlock: CodeBlockNode,
};

const manager = createMarkdownManager();

export const readMarkdown = (source: string) => manager.parse(source);

const EXTENSIONS = [...markdownSchema, Mark.create({ name: NOTED_MARK })];

/** Shows a document with the schema of the editor, and the marks of notes. */
export const renderMarkdown = (content: JSONContent) =>
	renderToReactElement({
		content,
		extensions: EXTENSIONS,
		options: { nodeMapping: NODES, markMapping: { [NOTED_MARK]: NotedWords } },
	});

/** The document of a Markdown text, with the schema of the editor. */
export function MarkdownContent({ source }: { source: string }) {
	return useMemo(() => renderMarkdown(readMarkdown(source)), [source]);
}
