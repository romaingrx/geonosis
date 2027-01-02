import { act } from "@testing-library/react";

/** Selects some characters of an element that starts with a text. */
export function select(element: HTMLElement, start: number, end: number) {
	const text = element.firstChild;
	if (!text) throw new Error("it has no text");
	act(() => {
		document.getSelection()?.setBaseAndExtent(text, start, text, end);
		document.dispatchEvent(new Event("selectionchange"));
	});
}
