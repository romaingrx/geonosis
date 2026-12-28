import { CommandButton, HotkeyTooltip } from "@geonosis/ui/commands/components";
import { registerCommands } from "@geonosis/ui/commands/store";
import {
	resetScopeCatalogForTests,
	declareScope,
} from "@geonosis/ui/commands/types";
import { testCommandId } from "@geonosis/ui/testing";
import { TooltipProvider } from "@geonosis/ui/tooltip";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { renderWithTooltip } from "../fixtures/render";
import { findTooltip } from "../fixtures/tooltip";

const SCOPE = declareScope("test:hotkey-tooltip", ["test"]);

beforeEach(() => {
	resetScopeCatalogForTests();
	declareScope("test:hotkey-tooltip", ["test"]);
});

function renderWithCommand(
	shortcuts: Parameters<typeof registerCommands>[0][number]["shortcuts"],
) {
	const id = testCommandId("test.hotkey-tooltip");
	act(() => {
		registerCommands([
			{
				id,
				label: "Archive",
				scope: SCOPE,
				shortcuts,
				run() {},
			},
		]);
	});
	render(
		<TooltipProvider delay={0}>
			<HotkeyTooltip commandId={id}>
				<button type="button">Archive</button>
			</HotkeyTooltip>
		</TooltipProvider>,
	);
	return screen.getByRole("button", { name: "Archive" });
}

describe("<HotkeyTooltip>", () => {
	it("gives the trigger each single-key shortcut in aria-keyshortcuts", () => {
		const trigger = renderWithCommand(["Shift+E", ["G", "A"], "Alt+Delete"]);
		expect(trigger).toHaveAttribute("aria-keyshortcuts", "Shift+E Alt+Delete");
	});

	it("sets no aria-keyshortcuts when the only shortcut is a chord", () => {
		const trigger = renderWithCommand([["G", "A"]]);
		expect(trigger).not.toHaveAttribute("aria-keyshortcuts");
	});
});

describe("<CommandButton>", () => {
	it("shows its label override in the tooltip", async () => {
		const user = userEvent.setup();
		const id = testCommandId("test.hotkey-tooltip");
		act(() => {
			registerCommands([
				{
					id,
					label: "Add to the current tab",
					scope: SCOPE,
					shortcuts: ["C"],
					run() {},
				},
			]);
		});
		renderWithTooltip(<CommandButton commandId={id} label="Add note" />);

		await user.hover(screen.getByRole("button", { name: "Add note" }));

		const tooltip = await findTooltip();
		expect(tooltip).toHaveTextContent("Add note");
		expect(tooltip).not.toHaveTextContent("Add to the current tab");
	});
});
