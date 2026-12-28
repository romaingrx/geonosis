import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { createMarkdownExtensions } from "../../src/components/markdown/schema";

const editors: Editor[] = [];

afterEach(() => {
	for (const editor of editors.splice(0)) editor.destroy();
});

function newEditor(): Editor {
	const element = document.createElement("div");
	document.body.append(element);
	const editor = new Editor({
		element,
		extensions: createMarkdownExtensions(),
		content: "<p>Hi</p>",
	});
	editor.commands.focus("end");
	editors.push(editor);
	return editor;
}

function press(editor: Editor, init: KeyboardEventInit): KeyboardEvent {
	const event = new KeyboardEvent("keydown", {
		key: "Enter",
		bubbles: true,
		cancelable: true,
		...init,
	});
	editor.view.dom.dispatchEvent(event);
	return event;
}

describe("the Markdown editor", () => {
	it.each([{ metaKey: true }, { ctrlKey: true }])(
		"leaves Mod+Enter to the form %o",
		(modifier) => {
			const editor = newEditor();

			const event = press(editor, modifier);

			expect(event.defaultPrevented).toBe(false);
			expect(editor.getHTML()).toBe("<p>Hi</p>");
		},
	);

	it("adds a hard break on Shift+Enter", () => {
		const editor = newEditor();

		const event = press(editor, { shiftKey: true });

		expect(event.defaultPrevented).toBe(true);
		expect(editor.getHTML()).toBe("<p>Hi<br></p>");
	});
});
