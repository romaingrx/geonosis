import { mockViewport } from "jsdom-testing-mocks";
import { afterAll, afterEach, beforeAll } from "vitest";

/**
 * Test fixture for `window.matchMedia`, built on `jsdom-testing-mocks`'s
 * `mockViewport`. jsdom's own `matchMedia` answers for a fixed 1024 px
 * window. Components in `@geonosis/ui` (`useIsMobile`, `<FormDialog>`) read
 * it to choose between desktop and mobile layouts.
 *
 * Use this from any test file that exercises responsive behaviour:
 *
 * ```ts
 * const viewport = setupViewport({ initial: "desktop" });
 *
 * it("opens the drawer on mobile", () => {
 *   viewport.setMobile();
 *   render(<MyComponent />);
 *   // ...
 * });
 * ```
 */
type ViewportMode = "desktop" | "mobile";

export interface SetupViewportOpts {
	initial?: ViewportMode;
}

export interface ViewportFixture {
	setMobile(): void;
	setDesktop(): void;
}

interface ViewportDimensions {
	width: string;
	height: string;
}

function pxDimensions(width: number, height: number): ViewportDimensions {
	return { width: `${width}px`, height: `${height}px` };
}

function resolveDefaults(opts: SetupViewportOpts) {
	return {
		desktop: pxDimensions(1280, 800),
		mobile: pxDimensions(375, 667),
		initial: opts.initial ?? "desktop",
	};
}

export function setupViewport(opts: SetupViewportOpts = {}): ViewportFixture {
	const dimensions = resolveDefaults(opts);
	let viewport: ReturnType<typeof mockViewport> | null = null;

	function applyMode(mode: ViewportMode) {
		viewport?.set(dimensions[mode]);
	}

	beforeAll(() => {
		viewport = mockViewport(dimensions[dimensions.initial]);
	});

	afterEach(() => {
		applyMode(dimensions.initial);
	});

	afterAll(() => {
		viewport?.cleanup();
		viewport = null;
	});

	return {
		setMobile: () => applyMode("mobile"),
		setDesktop: () => applyMode("desktop"),
	};
}
