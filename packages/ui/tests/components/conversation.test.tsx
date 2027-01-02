import {
	Conversation,
	Step,
	StepObject,
	Work,
} from "@geonosis/ui/components/conversation";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let viewPx = 100;
let textPx = 500;
const observers = new Map<Element, () => void>();

/** jsdom has no layout, so the test gives the heights. */
function grow(px: number) {
	textPx += px;
	act(() => {
		for (const tell of observers.values()) tell();
	});
}

function shrinkView(scroller: HTMLElement, px: number) {
	viewPx -= px;
	act(() => observers.get(scroller)?.());
}

function renderConversation() {
	render(
		<Conversation label="Conversation" newestLabel="Newest">
			<Work summary="Worked for 2m" open onOpenChange={() => {}}>
				<Step
					line={
						<>
							Ran <StepObject>pytest</StepObject>
						</>
					}
					problem="failed"
				>
					1 failed
				</Step>
			</Work>
		</Conversation>,
	);
	const region = screen.getByRole("region", { name: "Conversation" });
	// The element that scrolls has no role of its own.
	const scroller = region.querySelector<HTMLElement>("[tabindex='0']");
	if (!scroller) throw new Error("The conversation does not scroll.");
	grow(0);
	return scroller;
}

beforeEach(() => {
	viewPx = 100;
	textPx = 500;
	vi.stubGlobal(
		"ResizeObserver",
		class {
			readonly tell: () => void;
			readonly parts: Element[] = [];
			constructor(tell: () => void) {
				this.tell = tell;
			}
			observe(part: Element) {
				this.parts.push(part);
				observers.set(part, this.tell);
			}
			unobserve() {}
			disconnect() {
				for (const part of this.parts) observers.delete(part);
			}
		},
	);
	vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
		() => textPx,
	);
	vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(
		() => viewPx,
	);
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("Conversation", () => {
	it("follows the end while the reader is there", () => {
		const scroller = renderConversation();

		grow(50);

		expect(scroller.scrollTop).toBe(550);
		expect(screen.queryByRole("button", { name: "Newest" })).toBeNull();
	});

	it("follows the end when what stands below takes more room", () => {
		const scroller = renderConversation();
		// jsdom lets a place stand below the end, so the test puts it back.
		scroller.scrollTop = 400;

		shrinkView(scroller, 40);

		expect(scroller.scrollTop).toBe(500);
	});

	it("keeps the place of a reader further up, until they go to the newest", async () => {
		const scroller = renderConversation();
		scroller.scrollTop = 120;
		fireEvent.scroll(scroller);

		grow(50);
		expect(scroller.scrollTop).toBe(120);

		await userEvent.click(screen.getByRole("button", { name: "Newest" }));
		grow(50);
		expect(scroller.scrollTop).toBe(600);
	});

	it("keeps the place when the reader opens a step", async () => {
		const scroller = renderConversation();

		await userEvent.click(
			screen.getByRole("button", { name: "Ran pytest failed" }),
		);
		grow(200);

		expect(screen.getByText("1 failed")).toBeVisible();
		expect(scroller.scrollTop).toBe(500);
	});

	it("still follows after the reader opens a step of a short text", async () => {
		textPx = 60;
		const scroller = renderConversation();

		await userEvent.click(
			screen.getByRole("button", { name: "Ran pytest failed" }),
		);
		grow(20);
		grow(300);

		expect(scroller.scrollTop).toBe(380);
	});

	it("still follows when the text grows before the scroll is told", () => {
		const scroller = renderConversation();

		textPx += 200;
		fireEvent.scroll(scroller);
		grow(0);

		expect(scroller.scrollTop).toBe(700);
	});

	it("has no axe violations", async () => {
		renderConversation();

		await expectNoAxeViolations(document.body);
	});
});
