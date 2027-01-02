import { Placeholder, Selection } from "@tiptap/extensions";
import { type Editor, useEditor } from "@tiptap/react";
import { useEffect, useMemo, useRef } from "react";
import { FloatingMenus, type FormatGroups, SlashCommand } from "../format-menu";
import { HighlightCode } from "./highlight-code";
import { createMarkdownExtensions } from "./schema";

const BLOCKS: FormatGroups = [
	["heading1", "heading2", "heading3"],
	["bulletList", "orderedList", "taskList"],
	["blockquote", "codeBlock", "table", "divider"],
];

export interface MarkdownEditorOptions {
	/** The stored Markdown, or `null` for a blank text. A value that the editor
	 *  did not report itself replaces the content. */
	value: string | null;
	placeholder?: string;
	/** Puts the focus at the end of the text once the editor is there. */
	autoFocus?: boolean;
	/** The text stays as it is, for example while it is sent. */
	readOnly?: boolean;
	/** HTML attributes of the editable element, for example its ARIA name. */
	attributes?: Record<string, string>;
	onChange?: (value: string | null) => void;
	onFocus?: () => void;
	onBlur?: () => void;
}

function readMarkdown(editor: Editor): string | null {
	const markdown = editor.getMarkdown();
	return markdown.trim() === "" ? null : markdown;
}

/** The TipTap editor of a Markdown text, in step with `value`. */
export function useMarkdownEditor({
	value,
	placeholder,
	autoFocus = false,
	readOnly = false,
	attributes,
	onChange,
	onFocus,
	onBlur,
}: MarkdownEditorOptions): Editor | null {
	const extensions = useMemo(
		() => [
			...createMarkdownExtensions(),
			HighlightCode,
			FloatingMenus,
			SlashCommand.configure({ groups: BLOCKS }),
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
		autofocus: autoFocus ? "end" : false,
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
			// TipTap ignores a later change of its own `editable`.
			editable: () => !readOnly,
			// A props update replaces the attributes, `role` of TipTap included.
			attributes: {
				role: "textbox",
				// A read-only text keeps the focus.
				tabindex: "0",
				"aria-readonly": String(readOnly),
				...attributes,
				class: "focus:outline-none",
			},
		},
	});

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

	return editor;
}
