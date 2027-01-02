/** A line of a diff by its text. The library keeps the lines in a shadow root
 *  for each file, which no query of Testing Library looks into. */
export function codeLine(text: string): Element {
	for (const { shadowRoot } of document.querySelectorAll("*")) {
		for (const line of shadowRoot?.querySelectorAll("[data-line]") ?? []) {
			if (line.textContent.trim() === text) return line;
		}
	}
	throw new Error(`No line says "${text}".`);
}
