import { CommandPropertyChip } from "@geonosis/ui/commands/components";
import { registerCommands } from "@geonosis/ui/commands/store";
import {
	resetScopeCatalogForTests,
	declareScope,
} from "@geonosis/ui/commands/types";
import { PropertyChip, PropertyChips } from "@geonosis/ui/components/property";
import { testCommandId } from "@geonosis/ui/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithTooltip } from "../fixtures/render";
import { findTooltip } from "../fixtures/tooltip";

/** jsdom has no layout: each part that has `data-overflows` reports a
 *  content wider than its box. */
function mockOverflow() {
	vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(
		function (this: HTMLElement) {
			return this.dataset["overflows"] === undefined ? 0 : 300;
		},
	);
	vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(0);
}

describe("PropertyChip", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("names each value by its field for screen readers", async () => {
		const { container } = renderWithTooltip(
			<PropertyChips>
				<PropertyChip label="Office">Brussels</PropertyChip>
			</PropertyChips>,
		);

		expect(screen.getByRole("term")).toHaveTextContent("Office");
		expect(screen.getByRole("definition")).toHaveTextContent("Brussels");
		expect(screen.queryByRole("button")).toBeNull();
		await expectNoAxeViolations(container);
	});

	it("shows the label and the hint in a tooltip", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<PropertyChips>
				<PropertyChip label="SLA deadline" hint="in 5 days">
					Day 20/25
				</PropertyChip>
			</PropertyChips>,
		);

		await user.hover(screen.getByText("Day 20/25"));

		const tooltip = await findTooltip();
		expect(tooltip).toHaveTextContent("SLA deadline");
		expect(tooltip).toHaveTextContent("in 5 days");
	});

	const ELLIPSIS = { textOverflow: "ellipsis" } as const;

	it("shows a value that its column cuts in full in the tooltip", async () => {
		const user = userEvent.setup();
		const email = "atelier@central.example";
		mockOverflow();
		renderWithTooltip(
			<PropertyChips>
				<PropertyChip label="Email">
					<span data-overflows style={ELLIPSIS}>
						{email}
					</span>
				</PropertyChip>
			</PropertyChips>,
		);

		await user.hover(screen.getByText(email));

		const tooltip = await findTooltip();
		expect(tooltip).toHaveTextContent("Email");
		expect(tooltip).toHaveTextContent(email);
	});

	it("leaves the text for screen readers out of the tooltip", async () => {
		const user = userEvent.setup();
		mockOverflow();
		renderWithTooltip(
			<PropertyChips>
				<PropertyChip label="Address">
					<span data-overflows style={ELLIPSIS}>
						Rue Neuve 12, Brussels
						<span className="sr-only">Open in Google Maps</span>
					</span>
				</PropertyChip>
			</PropertyChips>,
		);

		await user.hover(screen.getByText("Rue Neuve 12, Brussels"));

		const tooltip = await findTooltip();
		expect(tooltip).toHaveTextContent("Rue Neuve 12, Brussels");
		expect(tooltip).not.toHaveTextContent("Open in Google Maps");
	});

	it("does not take the initials of an avatar that overflows for the value", async () => {
		const user = userEvent.setup();
		mockOverflow();
		renderWithTooltip(
			<PropertyChips>
				<PropertyChip label="Manager">
					<span aria-hidden="true" data-overflows style={ELLIPSIS}>
						MW
					</span>
					<span style={ELLIPSIS}>Marc Wouters</span>
				</PropertyChip>
			</PropertyChips>,
		);

		await user.hover(screen.getByText("Marc Wouters"));

		expect(await findTooltip()).toHaveTextContent(/^Manager$/);
	});

	it("shows only the label in the tooltip when the value fits", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<PropertyChips>
				<PropertyChip label="Office">Brussels</PropertyChip>
			</PropertyChips>,
		);

		await user.hover(screen.getByText("Brussels"));

		expect(await findTooltip()).toHaveTextContent(/^Office$/);
	});

	it("opens the editor of the property on a click", async () => {
		const user = userEvent.setup();
		const onEdit = vi.fn();
		const { container } = renderWithTooltip(
			<PropertyChips>
				<PropertyChip label="Office" onEdit={onEdit}>
					Brussels
				</PropertyChip>
			</PropertyChips>,
		);

		await user.click(screen.getByRole("button", { name: "Brussels" }));

		expect(onEdit).toHaveBeenCalledOnce();
		await expectNoAxeViolations(container);
	});
});

const SCOPE_ID = "test:property-chip";
const id = testCommandId("test.move");

function register(enabled: boolean, run: () => void) {
	const scope = declareScope(SCOPE_ID, ["test"]);
	act(() => {
		registerCommands([
			{
				id,
				label: "Move to office…",
				scope,
				shortcuts: ["Shift+O"],
				enabled,
				run,
			},
		]);
	});
}

function renderChip() {
	renderWithTooltip(
		<PropertyChips>
			<CommandPropertyChip commandId={id} label="Office">
				Brussels
			</CommandPropertyChip>
		</PropertyChips>,
	);
}

describe("CommandPropertyChip", () => {
	beforeEach(() => {
		resetScopeCatalogForTests();
	});

	it("runs the command on a click and shows its shortcut", async () => {
		const user = userEvent.setup();
		const run = vi.fn();
		register(true, run);
		renderChip();

		const chip = screen.getByRole("button", {
			name: "Brussels, Move to office…",
		});
		expect(chip).toHaveAttribute("aria-keyshortcuts", "Shift+O");
		await user.hover(chip);
		expect(await findTooltip()).toHaveTextContent("Office");
		await user.click(chip);

		expect(run).toHaveBeenCalledOnce();
	});

	it("stays read-only when the command is disabled", () => {
		register(false, vi.fn());
		renderChip();

		expect(screen.queryByRole("button")).toBeNull();
		expect(screen.getByRole("definition")).toHaveTextContent("Brussels");
	});
});
