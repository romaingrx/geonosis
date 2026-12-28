import { keyIsFree } from "@geonosis/ui/lib/key-target";
import { afterEach, describe, expect, it } from "vitest";

type KeyEvent = Parameters<typeof keyIsFree>[0];

let mounted: HTMLElement | null = null;

afterEach(() => {
	mounted?.remove();
	mounted = null;
});

/** Puts `html` in a root on the page and gives the root and the element
 *  with `id="target"`. */
function mount(html: string) {
	const root = document.createElement("div");
	root.innerHTML = html;
	document.body.append(root);
	mounted = root;
	const target = root.querySelector("#target");
	if (target === null) throw new Error("The markup has no #target");
	return { root, target };
}

function keyDown(target: EventTarget, changes: Partial<KeyEvent> = {}) {
	return {
		key: "ArrowRight",
		target,
		defaultPrevented: false,
		altKey: false,
		ctrlKey: false,
		metaKey: false,
		shiftKey: false,
		...changes,
	} satisfies KeyEvent;
}

/** jsdom has no layout, so a box reports the sizes that a test gives. */
function setWidths(box: Element, scrollWidth: number, clientWidth: number) {
	Object.defineProperty(box, "scrollWidth", {
		configurable: true,
		value: scrollWidth,
	});
	Object.defineProperty(box, "clientWidth", {
		configurable: true,
		value: clientWidth,
	});
}

describe("keyIsFree", () => {
	it("is free for a plain ArrowRight on a box in the root", () => {
		const { root, target } = mount(`<div><div id="target"></div></div>`);

		expect(keyIsFree(keyDown(target), root)).toBe(true);
	});

	it("is not free when a handler took the key", () => {
		const { root, target } = mount(`<div id="target"></div>`);

		expect(keyIsFree(keyDown(target, { defaultPrevented: true }), root)).toBe(
			false,
		);
	});

	it.each([
		{ held: "Alt", changes: { altKey: true } },
		{ held: "Control", changes: { ctrlKey: true } },
		{ held: "Meta", changes: { metaKey: true } },
		{ held: "Shift", changes: { shiftKey: true } },
	])("is not free with $held held", ({ changes }) => {
		const { root, target } = mount(`<div id="target"></div>`);

		expect(keyIsFree(keyDown(target, changes), root)).toBe(false);
	});

	it.each([
		{ field: "an input", html: `<input id="target" />` },
		{ field: "a text area", html: `<textarea id="target"></textarea>` },
		{
			field: "an editable box",
			html: `<div contenteditable="true"><p id="target">Text</p></div>`,
		},
	])("is not free in $field", ({ html }) => {
		const { root, target } = mount(html);

		expect(keyIsFree(keyDown(target), root)).toBe(false);
	});

	it.each(["ArrowLeft", "ArrowRight"])("is not free for %s on a tab", (key) => {
		const { root, target } = mount(
			`<div role="tablist"><button id="target" role="tab">Sheet 1</button></div>`,
		);

		expect(keyIsFree(keyDown(target, { key }), root)).toBe(false);
	});

	it("is free for ArrowRight on the trigger of a popup", () => {
		const { root, target } = mount(
			`<button id="target" aria-haspopup="dialog">Photo 1</button>`,
		);

		expect(keyIsFree(keyDown(target), root)).toBe(true);
	});

	it("is not free for ArrowDown on the trigger of a popup", () => {
		const { root, target } = mount(
			`<button id="target" aria-haspopup="menu">More</button>`,
		);

		expect(keyIsFree(keyDown(target, { key: "ArrowDown" }), root)).toBe(false);
	});

	it("is not free for a target outside the root", () => {
		const { root } = mount(`<div id="target"></div>`);
		const outside = document.createElement("div");

		expect(keyIsFree(keyDown(outside), root)).toBe(false);
	});

	it("is not free in a box that scrolls sideways", () => {
		const { root, target } = mount(
			`<div id="table" style="overflow-x: auto"><div id="target"></div></div>`,
		);
		const table = root.querySelector("#table");
		if (table === null) throw new Error("The markup has no #table");
		setWidths(table, 2000, 500);

		expect(keyIsFree(keyDown(target), root)).toBe(false);
	});

	it("is free in a box that can scroll sideways but fits", () => {
		const { root, target } = mount(
			`<div id="table" style="overflow-x: auto"><div id="target"></div></div>`,
		);
		const table = root.querySelector("#table");
		if (table === null) throw new Error("The markup has no #table");
		setWidths(table, 500, 500);

		expect(keyIsFree(keyDown(target), root)).toBe(true);
	});
});
