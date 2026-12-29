import { EditorContent } from "@tiptap/react";
import type { Ref } from "react";
import { cn } from "../../lib/utils";
import { type EditorHandle, useEditorHandle } from "../editor-handle";
import {
	FormatBubbleMenu,
	type FormatGroups,
	LinkBubbleMenu,
	SlashMenu,
	TableBubbleMenu,
} from "../format-menu";
import { MARKDOWN_CLASS } from "./classes";
import {
	type MarkdownEditorOptions,
	useMarkdownEditor,
} from "./use-markdown-editor";

const TOOLBAR: FormatGroups = [
	["bold", "italic", "strike", "code"],
	["heading1", "heading2", "heading3"],
	["bulletList", "orderedList", "taskList"],
	["blockquote", "codeBlock"],
];

export interface MarkdownEditorProps extends MarkdownEditorOptions {
	className?: string;
	ref?: Ref<EditorHandle>;
}

/** Edits a Markdown text: its marks and its blocks. */
export function MarkdownEditor({
	className,
	ref,
	...options
}: MarkdownEditorProps) {
	const editor = useMarkdownEditor(options);
	useEditorHandle(ref, editor);

	return (
		<>
			<EditorContent
				editor={editor}
				className={cn(MARKDOWN_CLASS, className)}
			/>
			{editor ? (
				<>
					<FormatBubbleMenu editor={editor} groups={TOOLBAR} />
					<LinkBubbleMenu editor={editor} />
					<TableBubbleMenu editor={editor} />
					<SlashMenu editor={editor} />
				</>
			) : null}
		</>
	);
}
