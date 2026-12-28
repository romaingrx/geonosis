import { vi } from "vitest";

/**
 * Side-effect import that polyfills the handful of browser APIs jsdom
 * doesn't ship but `@geonosis/ui` components touch:
 *
 * - `ResizeObserver` — `<Carousel>` (via `embla-carousel`) and the Base UI
 *   tabs and drawer create one on mount. Without it they throw on render.
 * - `IntersectionObserver` — `<Carousel>` (via `embla-carousel`) watches its
 *   slides on mount. The stub never reports an intersection, which leaves the
 *   carousel on its first slide.
 * - `document.elementFromPoint` — the TipTap markdown editor (via
 *   `prosemirror-view`) calls it on a mouse down in the text.
 * - `Range.getClientRects` / `Range.getBoundingClientRect` — the TipTap
 *   markdown editor measures the selection after each input. The stubs
 *   report an empty rect.
 * - `HTMLElement.isContentEditable` — the hotkeys of `@tanstack/hotkeys`
 *   read it to ignore the keys that the user types in an editor.
 * - `reportError` — the capture store reports a failed photo write with it.
 *   The polyfill dispatches an `error` event on `window`, as a browser does.
 *
 * Tests using `@geonosis/ui` components in jsdom should add this side-effect
 * import to their `vitest` setup file:
 *
 * ```ts
 * // tests/setup.ts
 * import "@geonosis/ui/testing/jsdom-polyfills";
 * ```
 *
 * Polyfills are idempotent — re-importing is a no-op.
 */

class ResizeObserverStub {
	observe = vi.fn();
	unobserve = vi.fn();
	disconnect = vi.fn();
}

// The DOM types declare each browser API, and jsdom omits some of them.
const globals: Partial<typeof globalThis> = globalThis;

globals.ResizeObserver ??= ResizeObserverStub;

class IntersectionObserverStub {
	readonly root = null;
	readonly rootMargin = "";
	readonly scrollMargin = "";
	readonly thresholds: ReadonlyArray<number> = [];
	observe = vi.fn();
	unobserve = vi.fn();
	disconnect = vi.fn();
	takeRecords = vi.fn(() => []);
}

globals.IntersectionObserver ??= IntersectionObserverStub;

if (
	typeof window !== "undefined" &&
	typeof globalThis.reportError !== "function"
) {
	globalThis.reportError = (error: unknown) => {
		window.dispatchEvent(
			new ErrorEvent("error", { error, message: String(error) }),
		);
	};
}

if (typeof document !== "undefined") {
	const documentApi: Partial<Document> = document;
	documentApi.elementFromPoint ??= () => null;
}

// The Base UI lists and the table highlight scroll a row into view. jsdom's
// Element does not implement it.
if (
	typeof Element !== "undefined" &&
	!(Element.prototype as { scrollIntoView?: () => void }).scrollIntoView
) {
	(Element.prototype as { scrollIntoView: () => void }).scrollIntoView =
		() => {};
}

if (typeof Range !== "undefined") {
	const proto: Partial<Range> = Range.prototype;
	proto.getClientRects ??= () => Object.assign([], { item: () => null });
	proto.getBoundingClientRect ??= () => new DOMRect();
}

if (
	typeof HTMLElement !== "undefined" &&
	!("isContentEditable" in HTMLElement.prototype)
) {
	Object.defineProperty(HTMLElement.prototype, "isContentEditable", {
		configurable: true,
		get(this: HTMLElement) {
			const host = this.closest("[contenteditable]");
			return host !== null && host.getAttribute("contenteditable") !== "false";
		},
	});
}
