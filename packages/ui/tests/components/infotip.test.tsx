import { Infotip } from "@geonosis/ui/components/infotip";
import { overlayStack } from "@geonosis/ui/overlay-layer";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

function renderInfotip() {
	render(
		<Infotip content="Only an owner can change this role">
			<span>Owner</span>
		</Infotip>,
	);
	return screen.getByRole("button", { name: "Owner" });
}

describe("<Infotip>", () => {
	it("opens from the keyboard, describes the popup with the content, and gives the focus back on Escape", async () => {
		const user = userEvent.setup();
		const trigger = renderInfotip();

		await user.tab();
		expect(trigger).toHaveFocus();
		await user.keyboard("{Enter}");

		const popup = await screen.findByRole("dialog");
		expect(popup).toHaveAccessibleDescription(
			"Only an owner can change this role",
		);
		expect(trigger).toHaveAttribute("aria-expanded", "true");

		await user.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(trigger).toHaveFocus();
	});

	it("opens on hover without a delay", async () => {
		const user = userEvent.setup();
		const trigger = renderInfotip();

		await user.hover(trigger);

		expect(await screen.findByRole("dialog")).toHaveTextContent(
			"Only an owner can change this role",
		);
	});

	it("puts a popover layer on the overlay stack when a press opens it", async () => {
		const user = userEvent.setup();
		const trigger = renderInfotip();

		trigger.focus();
		await user.keyboard("{Enter}");
		await screen.findByRole("dialog");

		expect(overlayStack.getState().layers.map((layer) => layer.kind)).toEqual([
			"popover",
		]);
	});

	it("puts no layer on the overlay stack when a hover opens it", async () => {
		const user = userEvent.setup();
		renderInfotip();

		await user.hover(screen.getByRole("button", { name: "Owner" }));
		await screen.findByRole("dialog");

		expect(overlayStack.getState().layers).toEqual([]);
	});
});
