import {
	PopoverSheet,
	PopoverSheetContent,
	PopoverSheetTrigger,
} from "@geonosis/ui/components/popover-sheet";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/**
 * A `matchMedia` that delivers a change to one listener at a time. A
 * browser runs the microtasks, and so a React render, after each
 * listener. `mockViewport` calls all the listeners in one loop.
 */
function installStepwiseMatchMedia(initialMatches: boolean) {
	let matches = initialMatches;
	const listeners: Array<() => void> = [];
	const original = window.matchMedia;
	window.matchMedia = (media: string) =>
		({
			get matches() {
				return matches;
			},
			media,
			onchange: null,
			addEventListener: (_type: string, listener: () => void) => {
				listeners.push(listener);
			},
			removeEventListener: (_type: string, listener: () => void) => {
				const index = listeners.indexOf(listener);
				if (index === -1) throw new Error("Unknown media listener");
				listeners.splice(index, 1);
			},
			addListener: () => {},
			removeListener: () => {},
			dispatchEvent: () => false,
		}) as unknown as MediaQueryList;
	return {
		change(next: boolean) {
			matches = next;
			for (const listener of listeners) act(listener);
		},
		restore() {
			window.matchMedia = original;
		},
	};
}

let media: ReturnType<typeof installStepwiseMatchMedia>;

beforeEach(() => {
	media = installStepwiseMatchMedia(true);
});

afterEach(() => {
	media.restore();
});

describe("<PopoverSheet>", () => {
	it("keeps its content open when the viewport grows from a phone to a desktop", () => {
		render(
			<PopoverSheet open onOpenChange={() => {}}>
				<PopoverSheetContent title="Notifications">Inbox</PopoverSheetContent>
			</PopoverSheet>,
		);
		expect(screen.getByRole("dialog")).toHaveTextContent("Inbox");

		media.change(false);

		expect(
			screen.getByRole("dialog", { name: "Notifications" }),
		).toHaveTextContent("Inbox");
	});

	it("keeps its trigger when the viewport grows from a phone to a desktop", () => {
		render(
			<PopoverSheet>
				<PopoverSheetTrigger
					render={<button type="button" aria-label="Notifications" />}
				/>
			</PopoverSheet>,
		);

		media.change(false);

		expect(screen.getByRole("button", { name: "Notifications" })).toBeVisible();
	});
});
