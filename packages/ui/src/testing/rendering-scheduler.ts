/**
 * Gives the jsdom window a new rendering scheduler. jsdom runs the animation
 * frames, the focus fixup, and the media query updates of a window on one
 * `setTimeout`. A test that ends with fake timers drops that timer, and the
 * window then runs no frame again. The test files of a worker share the
 * window, so each test must end with a new scheduler. A test in the node
 * environment or in a real browser has no jsdom window, so it has nothing to
 * reset.
 */
export function resetRenderingScheduler(): void {
	if (typeof window === "undefined" || !navigator.userAgent.includes("jsdom")) {
		return;
	}
	const scheduler: unknown = Reflect.get(window, "_renderingScheduler");
	const root: unknown = Reflect.get(window, "_document");
	if (
		typeof scheduler !== "object" ||
		scheduler === null ||
		root === undefined
	) {
		throw new Error("jsdom has no rendering scheduler on its window.");
	}
	Reflect.set(
		window,
		"_renderingScheduler",
		Reflect.construct(scheduler.constructor, [root]),
	);
}
