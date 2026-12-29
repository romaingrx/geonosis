/** A pattern that finds `text` anywhere, for the text matchers of jest-dom. */
export function containing(text: string): RegExp {
	return new RegExp(text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&"));
}

/** The text of each paragraph of an editor, as `<p>` elements hold it. A
 *  line break gives no text. */
export function paragraphTexts(editor: HTMLElement): (string | null)[] {
	return Array.from(editor.querySelectorAll("p"), (p) => p.textContent);
}
