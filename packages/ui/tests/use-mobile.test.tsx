import { render, screen, waitFor } from "@testing-library/react";
import { createContext, memo, useContext } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useIsMobile } from "../src/hooks/use-mobile";

let phoneViewport = false;
const changeListeners = new Set<EventListenerOrEventListenerObject>();

class FakeMediaQueryList extends EventTarget implements MediaQueryList {
	readonly media: string;
	onchange = null;

	constructor(media: string) {
		super();
		this.media = media;
	}

	get matches(): boolean {
		return phoneViewport;
	}

	addListener(): void {}

	removeListener(): void {}

	override addEventListener(
		type: string,
		listener: EventListenerOrEventListenerObject | null,
	): void {
		if (type === "change" && listener !== null) changeListeners.add(listener);
	}

	override removeEventListener(
		_type: string,
		listener: EventListenerOrEventListenerObject | null,
	): void {
		if (listener !== null) changeListeners.delete(listener);
	}
}

/** Calls the `change` listeners as a browser does: React renders between
 *  two listeners. */
async function resizeToPhone() {
	phoneViewport = true;
	for (const listener of changeListeners) {
		const event = new Event("change");
		if (typeof listener === "function") listener(event);
		else listener.handleEvent(event);
		// oxlint-disable-next-line no-await-in-loop -- React must render between two listeners, as in a browser.
		await new Promise((resolve) => {
			setTimeout(resolve, 0);
		});
	}
}

const ParentPhone = createContext<boolean | null>(null);
const renders: Array<{ parent: boolean | null; own: boolean }> = [];

/** Base UI renders the content of a popup behind a memo, as this child. */
const Child = memo(function Child() {
	const parent = useContext(ParentPhone);
	const own = useIsMobile();
	renders.push({ parent, own });
	return <p>{own ? "phone" : "desktop"}</p>;
});

function Parent() {
	const phone = useIsMobile();
	return (
		<ParentPhone.Provider value={phone}>
			<Child />
		</ParentPhone.Provider>
	);
}

beforeEach(() => {
	phoneViewport = false;
	changeListeners.clear();
	renders.length = 0;
	vi.spyOn(window, "matchMedia").mockImplementation(
		(media) => new FakeMediaQueryList(media),
	);
});

afterEach(() => {
	vi.restoreAllMocks();
});

it("gives a parent and its child the same viewport in each render", async () => {
	render(<Parent />);
	await resizeToPhone();

	await waitFor(() => {
		expect(screen.getByText("phone")).toBeInTheDocument();
	});
	expect(renders.filter(({ parent, own }) => parent !== own)).toEqual([]);
});
