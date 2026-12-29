import {
	Sidebar,
	SidebarMenuButton,
	SidebarProvider,
	SidebarRail,
	SidebarTrigger,
} from "@geonosis/ui/components/sidebar";
import { setupViewport } from "@geonosis/ui/testing/viewport";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithTooltip } from "./fixtures/render";

function renderSidebar(side: "left" | "right" = "left") {
	render(
		<SidebarProvider>
			<Sidebar side={side}>Navigation</Sidebar>
			<SidebarTrigger />
		</SidebarProvider>,
	);
}

// The swipe gesture belongs to the Base UI drawer; it gets a manual check
// on a touch screen, not a jsdom test.
describe("Sidebar on a phone", () => {
	setupViewport({ initial: "mobile" });

	it.each(["left", "right"] as const)(
		"opens a drawer that swipes toward the %s edge",
		async (side) => {
			const user = userEvent.setup();
			renderSidebar(side);

			await user.click(screen.getByRole("button", { name: "Toggle sidebar" }));

			const drawer = await screen.findByRole("dialog", { name: "Sidebar" });
			expect(drawer).toHaveAttribute("data-swipe-direction", side);
			expect(drawer).toHaveTextContent("Navigation");
		},
	);

	it("measures a drag of the rail from the side of the drawer", async () => {
		const user = userEvent.setup();
		const onWidthChange = vi.fn();
		renderWithTooltip(
			<SidebarProvider onWidthChange={onWidthChange}>
				<Sidebar side="right">
					<SidebarRail />
				</Sidebar>
				<SidebarTrigger />
			</SidebarProvider>,
		);
		await user.click(screen.getByRole("button", { name: "Toggle sidebar" }));
		const drawer = await screen.findByRole("dialog", { name: "Sidebar" });
		const rail = within(drawer).getByRole("button", { name: "Toggle sidebar" });
		// jsdom has no pointer capture.
		rail.setPointerCapture = vi.fn();

		const { innerWidth } = window;
		fireEvent.pointerDown(rail, { button: 0, clientX: innerWidth - 256 });
		fireEvent.pointerMove(document, { clientX: innerWidth - 320 });

		expect(onWidthChange).toHaveBeenLastCalledWith("20.0rem");
	});

	it("shows the badge of a row when the desktop sidebar is collapsed", async () => {
		const user = userEvent.setup();
		render(
			<SidebarProvider defaultOpen={false}>
				<Sidebar>
					<SidebarMenuButton badge={42}>Runs</SidebarMenuButton>
				</Sidebar>
				<SidebarTrigger />
			</SidebarProvider>,
		);

		await user.click(screen.getByRole("button", { name: "Toggle sidebar" }));

		expect(
			await screen.findByRole("button", { name: "Runs 42" }),
		).toBeInTheDocument();
	});
});

describe("Sidebar on a desktop", () => {
	setupViewport({ initial: "desktop" });

	it("renders in place, not in a drawer", () => {
		renderSidebar();

		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(screen.getByText("Navigation")).toBeInTheDocument();
	});
});
