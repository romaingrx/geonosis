import {
	Sidebar,
	SidebarProvider,
	SidebarRail,
} from "@geonosis/ui/components/sidebar";
import { setupViewport } from "@geonosis/ui/testing/viewport";
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithTooltip } from "./fixtures/render";

const WINDOW_WIDTH = 1280;

function renderRail(
	side: "left" | "right" = "left",
	open = true,
	collapsible: "offcanvas" | "none" = "offcanvas",
) {
	const onOpenChange = vi.fn();
	const onWidthChange = vi.fn();
	vi.stubGlobal("innerWidth", WINDOW_WIDTH);
	renderWithTooltip(
		<SidebarProvider
			open={open}
			onOpenChange={onOpenChange}
			onWidthChange={onWidthChange}
		>
			<Sidebar side={side} collapsible={collapsible}>
				<SidebarRail />
			</Sidebar>
		</SidebarProvider>,
	);
	const rail = screen.getByRole("button", { name: "Toggle sidebar" });
	// jsdom has no pointer capture.
	rail.setPointerCapture = vi.fn();
	return { rail, onOpenChange, onWidthChange };
}

function drag(rail: HTMLElement, from: number, to: number) {
	fireEvent.pointerDown(rail, { button: 0, clientX: from });
	fireEvent.pointerMove(document, { clientX: to });
	fireEvent.pointerUp(document, { clientX: to });
}

describe("SidebarRail", () => {
	setupViewport({ initial: "desktop" });

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("collapses the sidebar on a click", () => {
		const { rail, onOpenChange, onWidthChange } = renderRail();

		drag(rail, 256, 256);

		expect(onOpenChange.mock.calls).toEqual([[false]]);
		expect(onWidthChange).not.toHaveBeenCalled();
	});

	it.each([1, 2])("ignores the mouse button %d", (button) => {
		const { rail, onOpenChange } = renderRail();

		fireEvent.pointerDown(rail, { button, clientX: 256 });
		fireEvent.pointerUp(document, { button, clientX: 256 });

		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it.each([
		["left", 256, 320],
		["right", WINDOW_WIDTH - 256, WINDOW_WIDTH - 320],
	] as const)("widens the %s sidebar on a drag", (side, from, to) => {
		const { rail, onOpenChange, onWidthChange } = renderRail(side);

		drag(rail, from, to);

		expect(onWidthChange.mock.calls).toEqual([["20.0rem"]]);
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("widens a right sidebar that does not collapse on a drag", () => {
		const { rail, onWidthChange } = renderRail("right", true, "none");

		drag(rail, WINDOW_WIDTH - 256, WINDOW_WIDTH - 320);

		expect(onWidthChange.mock.calls).toEqual([["20.0rem"]]);
	});

	it("stops at the smallest and the largest width", () => {
		const { rail, onWidthChange } = renderRail();

		drag(rail, 256, 200);
		drag(rail, 256, 900);

		expect(onWidthChange.mock.calls).toEqual([["14.0rem"], ["22.0rem"]]);
	});

	it.each([
		["left", 256, 100],
		["right", WINDOW_WIDTH - 256, WINDOW_WIDTH - 100],
	] as const)(
		"collapses the %s sidebar on a drag far below the smallest width",
		(side, from, to) => {
			const { rail, onOpenChange } = renderRail(side);

			drag(rail, from, to);

			expect(onOpenChange.mock.calls).toEqual([[false]]);
		},
	);

	it.each([
		["left", 0, 260],
		["right", WINDOW_WIDTH, WINDOW_WIDTH - 260],
	] as const)(
		"expands the collapsed %s sidebar on a drag",
		(side, from, to) => {
			const { rail, onOpenChange, onWidthChange } = renderRail(side, false);

			drag(rail, from, to);

			expect(onOpenChange.mock.calls).toEqual([[true]]);
			expect(onWidthChange.mock.calls).toEqual([["16.3rem"]]);
		},
	);
});
