import { Dialog, DialogContent, DialogTitle } from "@geonosis/ui/dialog";
import { Drawer, DrawerContent, DrawerTitle } from "@geonosis/ui/drawer";
import {
	OverlayLayerProvider,
	OverlayOpenProvider,
	overlayStack,
	useOverlayBelow,
	useOverlayLayer,
} from "@geonosis/ui/overlay-layer";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { holdExitAnimations, scrimSlots } from "./fixtures/overlays";

// Base UI keeps the popup mounted while it animates out.
function Overlay({ open }: { open: boolean }) {
	return (
		<OverlayOpenProvider open={open} closeOnBack={null}>
			<OverlayLayerProvider kind="menu">content</OverlayLayerProvider>
		</OverlayOpenProvider>
	);
}

describe("OverlayLayerProvider", () => {
	it("keeps a layer on the stack only while its overlay is open", () => {
		const { rerender, unmount } = render(<Overlay open />);
		expect(overlayStack.getState().layers).toHaveLength(1);

		rerender(<Overlay open={false} />);
		expect(overlayStack.getState().layers).toHaveLength(0);

		unmount();
	});

	it("throws outside OverlayOpenProvider, so no layer stays on the stack", () => {
		vi.spyOn(console, "error").mockImplementation(() => {});

		expect(() =>
			render(<OverlayLayerProvider kind="menu">content</OverlayLayerProvider>),
		).toThrow("OverlayOpenProvider");
		expect(overlayStack.getState().layers).toHaveLength(0);

		vi.restoreAllMocks();
	});
});

describe("useOverlayBelow", () => {
	it("returns the overlay under the one that holds the caller", () => {
		const seen: { own: unknown; below: unknown }[] = [];
		function Probe() {
			seen.push({ own: useOverlayLayer(), below: useOverlayBelow() });
			return null;
		}
		const { unmount } = render(
			<OverlayOpenProvider open closeOnBack={null}>
				<OverlayLayerProvider kind="popover">
					<OverlayLayerProvider kind="menu">
						<Probe />
					</OverlayLayerProvider>
				</OverlayLayerProvider>
			</OverlayOpenProvider>,
		);

		const [outer, inner] = overlayStack.getState().layers;
		const last = seen.at(-1);
		expect(last?.own).toBe(inner);
		expect(last?.below).toBe(outer);

		unmount();
	});
});

function DialogInDrawer() {
	return (
		<Drawer defaultOpen>
			<DrawerContent>
				<DrawerTitle>Edit</DrawerTitle>
				<Dialog defaultOpen>
					<DialogContent>
						<DialogTitle>Pick</DialogTitle>
					</DialogContent>
				</Dialog>
			</DrawerContent>
		</Drawer>
	);
}

function drawerPopup(): Element | null {
	return document.querySelector('[data-slot="drawer-content"]');
}

function Handoff() {
	const [step, setStep] = useState<"first" | "second">("first");
	return (
		<>
			<Dialog open={step === "first"}>
				<DialogContent>
					<DialogTitle>First</DialogTitle>
					<button type="button" onClick={() => setStep("second")}>
						Next
					</button>
				</DialogContent>
			</Dialog>
			<Dialog open={step === "second"}>
				<DialogContent>
					<DialogTitle>Second</DialogTitle>
				</DialogContent>
			</Dialog>
		</>
	);
}

describe("useModalLayer", () => {
	it("keeps one scrim and dims a drawer under a dialog inside it", async () => {
		render(<DialogInDrawer />);

		await screen.findByRole("dialog", { name: "Pick" });
		await waitFor(() => expect(drawerPopup()).toHaveAttribute("data-covered"));
		expect(scrimSlots()).toEqual(["drawer-overlay"]);
	});

	it("closes only the dialog on a press on its clear backdrop", async () => {
		render(<DialogInDrawer />);
		await screen.findByRole("dialog", { name: "Pick" });
		const backdrop = document.querySelector<HTMLElement>(
			'[data-slot="dialog-overlay"]',
		);
		if (!backdrop) throw new Error("the dialog has no backdrop");
		expect(backdrop).toHaveAttribute("data-stacked");

		await userEvent.setup().click(backdrop);

		await waitFor(() =>
			expect(screen.queryByRole("dialog", { name: "Pick" })).toBeNull(),
		);
		expect(screen.getByRole("dialog", { name: "Edit" })).toBeInTheDocument();
		expect(drawerPopup()).not.toHaveAttribute("data-covered");
	});

	it("keeps both scrims while one dialog closes and the next opens", async () => {
		holdExitAnimations();
		render(<Handoff />);

		await userEvent
			.setup()
			.click(await screen.findByRole("button", { name: "Next" }));

		await screen.findByRole("dialog", { name: "Second" });
		expect(
			document.querySelector('[data-slot="dialog-content"][data-closed]'),
		).toHaveTextContent("First");
		expect(scrimSlots()).toEqual(["dialog-overlay", "dialog-overlay"]);
	});
});
