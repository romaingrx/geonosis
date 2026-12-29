import { HardBreak } from "@tiptap/extension-hard-break";

/** The hard break of every rich text box. Only Shift+Enter adds one:
 *  Mod+Enter submits the form of the box (`SubmitButton`). */
export const ShiftEnterHardBreak = HardBreak.extend({
	addKeyboardShortcuts() {
		return { "Shift-Enter": () => this.editor.commands.setHardBreak() };
	},
});
