import { Placeholder } from "@tiptap/extension-placeholder";
import { type Editor, EditorContent, useEditor } from "@tiptap/react";
import { type Ref, useEffect, useMemo } from "react";
import { cn } from "../../lib/utils";
import { type EditorHandle, useEditorHandle } from "../editor-handle";
import { FormatBubbleMenu, type FormatGroups } from "../format-menu";
import { PROSE_CLASS } from "./classes";
import { createMarkdownExtensions } from "./schema";

const FORMATS: FormatGroups = [
	["bold", "italic", "strike", "code"],
	["heading1", "heading2"],
	["bulletList", "orderedList", "blockquote"],
];

export interface MarkdownEditorProps {
	/** The stored Markdown, or `null` for a blank text. It replaces the content
	 *  while the editor has no focus. */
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
			...(placeholder ? [Placeholder.configure({ placeholder })] : []),
		],
		[placeholder],
	);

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
		onUpdate: ({ editor: updated }) => onChange?.(readMarkdown(updated)),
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
		if (!editor || editor.isFocused || editor.getMarkdown() === (value ?? ""))
			return;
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
			<EditorContent editor={editor} className={cn(PROSE_CLASS, className)} />
			{editor && editable ? (
				<FormatBubbleMenu editor={editor} groups={FORMATS} />
			) : null}
		</>
	);
}
