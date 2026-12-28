import type { Editor } from "@tiptap/react";
import { type Ref, useImperativeHandle } from "react";

/** What a form reads from an editor: a field error moves the focus into it. */
export interface EditorHandle {
	focus: () => void;
}

export function useEditorHandle(
	ref: Ref<EditorHandle> | undefined,
	editor: Editor | null,
): void {
	useImperativeHandle(
		ref,
		() => ({
			focus: () => {
				if (!editor) throw new Error("The editor is not ready.");
				editor.commands.focus();
			},
		}),
		[editor],
	);
}
