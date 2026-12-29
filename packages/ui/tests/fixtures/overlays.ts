import { onTestFinished } from "vitest";

function unfinished(): void {}

/**
 * Holds each exit animation until the test calls `finish`. Base UI keeps
 * a closing popup and its backdrop mounted while the animation runs.
 */
export function holdExitAnimations(): { finish: () => void } {
	let finish: () => void = unfinished;
	const finished = new Promise<void>((resolve) => {
		finish = resolve;
	});
	const animation = { finished, pending: false, playState: "running" };
	Object.defineProperty(HTMLElement.prototype, "getAnimations", {
		configurable: true,
		value(this: HTMLElement) {
			return Object.hasOwn(this.dataset, "endingStyle") ? [animation] : [];
		},
	});
	onTestFinished(() => {
		Reflect.deleteProperty(HTMLElement.prototype, "getAnimations");
	});
	return { finish };
}

/** The `data-slot` of each backdrop that paints the scrim. */
export function scrimSlots(): Array<string | undefined> {
	return [
		...document.querySelectorAll<HTMLElement>(
			'[data-slot$="-overlay"]:not([data-stacked])',
		),
	].map((scrim) => scrim.dataset["slot"]);
}
