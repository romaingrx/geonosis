import { Placeholder, Selection } from "@tiptap/extensions";
import { type Editor, EditorContent, useEditor } from "@tiptap/react";
import { type Ref, useEffect, useMemo, useRef } from "react";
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
import { createMarkdownExtensions } from "./schema";

const TOOLBAR: FormatGroups = [
	["bold", "italic", "strike", "code"],
	["heading1", "heading2", "heading3"],
	["bulletList", "orderedList", "taskList"],
	["blockquote", "codeBlock"],
];

const BLOCKS: FormatGroups = [
	["heading1", "heading2", "heading3"],
	["bulletList", "orderedList", "taskList"],
	["blockquote", "codeBlock", "table", "divider"],
];

export interface MarkdownEditorProps {
	/** The stored Markdown, or `null` for a blank text. A value that the editor
	 *  did not report itself replaces the content. */
	value: string | null;
	editable?: boolean;
	/** Moves the focus to the end of the text whenever it turns `true`. */
	focusRequested?: boolean;
	placeholder?: string;
	/** HTML attributes of the editable element, for example its ARIA name. */
	attributes?: Record<string, string>;
	className?: string;
	onChange?: (value: string | null) => void;
	onFocus?: () => void;
	onBlur?: () => void;
	ref?: Ref<EditorHandle>;
}

function readMarkdown(editor: Editor): string | null {
	const markdown = editor.getMarkdown();
	return markdown.trim() === "" ? null : markdown;
}

/** Edits a Markdown text: its marks and its blocks. */
export function MarkdownEditor({
	value,
	editable = true,
	focusRequested = false,
	placeholder,
	attributes,
	className,
	onChange,
	onFocus,
	onBlur,
	ref,
}: MarkdownEditorProps) {
	const extensions = useMemo(
		() => [
			...createMarkdownExtensions(),
			// The selected text stays marked while the person types its link.
			Selection,
			...(placeholder ? [Placeholder.configure({ placeholder })] : []),
		],
		[placeholder],
	);

	// The values since the last one that came back as `value`. React can render
	// an older one after the person typed more, and it must not replace the text.
	const reported = useRef([value]);
	const editor = useEditor({
		content: value ?? "",
		contentType: "markdown",
		extensions,
		editable,
		immediatelyRender: false,
		// TipTap otherwise drops a document that a strict schema refuses.
		onContentError: ({ error }) => {
			throw error;
		},
		onUpdate: ({ editor: updated }) => {
			const markdown = readMarkdown(updated);
			reported.current.push(markdown);
			onChange?.(markdown);
		},
		onFocus: () => onFocus?.(),
		onBlur: () => onBlur?.(),
		editorProps: {
			// A props update replaces the attributes, `role` of TipTap included.
			attributes: {
				role: "textbox",
				...attributes,
				class: "focus:outline-none",
			},
		},
	});

	useEditorHandle(ref, editor);

	// oxlint-disable-next-line effects/no-direct-effect -- TipTap holds the document outside React.
	useEffect(() => {
		if (!editor) return;
		const echo = reported.current.lastIndexOf(value);
		if (echo !== -1) {
			reported.current.splice(0, echo);
			return;
		}
		reported.current = [value];
		editor.commands.setContent(value ?? "", {
			contentType: "markdown",
			emitUpdate: false,
		});
	}, [value, editor]);

	// oxlint-disable-next-line effects/no-direct-effect -- TipTap creates the editor after the first render.
	useEffect(() => {
		if (editor && focusRequested) editor.commands.focus("end");
	}, [editor, focusRequested]);

	// oxlint-disable-next-line effects/no-direct-effect -- TipTap holds the editable state outside React.
	useEffect(() => {
		if (editor && editor.isEditable !== editable) editor.setEditable(editable);
	}, [editor, editable]);

	return (
		<>
			<EditorContent
				editor={editor}
				className={cn(MARKDOWN_CLASS, className)}
			/>
			{editor && editable ? (
				<>
					<FormatBubbleMenu editor={editor} groups={TOOLBAR} />
					<LinkBubbleMenu editor={editor} />
					<TableBubbleMenu editor={editor} />
					<SlashMenu editor={editor} groups={BLOCKS} />
				</>
			) : null}
		</>
	);
}
