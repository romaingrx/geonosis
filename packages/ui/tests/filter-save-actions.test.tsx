import {
	FilterSaveActions,
	type FilterSaveActionsProps,
} from "@geonosis/ui/data-table/filters";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithTooltip } from "./fixtures/render";

function renderActions(props?: Partial<FilterSaveActionsProps>) {
	const onReset = vi.fn();
	const onCreateView = vi.fn();
	renderWithTooltip(
		<FilterSaveActions
			resetLabel="Clear"
			onReset={onReset}
			onCreateView={onCreateView}
			{...props}
		/>,
	);
	return { onReset, onCreateView };
}

describe("FilterSaveActions", () => {
	it("fires onCreateView from the plain Save button", async () => {
		const user = userEvent.setup();
		const { onCreateView } = renderActions();

		await user.click(screen.getByRole("button", { name: "Save" }));

		expect(onCreateView).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("menu")).not.toBeInTheDocument();
	});

	it("renders the reset label and fires onReset", async () => {
		const user = userEvent.setup();
		const { onReset } = renderActions({ resetLabel: "Reset" });

		await user.click(screen.getByRole("button", { name: "Reset" }));
		expect(onReset).toHaveBeenCalledTimes(1);
	});

	it("hides the reset control when resetDisabled", () => {
		renderActions({ resetDisabled: true });
		expect(
			screen.queryByRole("button", { name: "Clear" }),
		).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
	});

	it("opens the dropdown with both items and fires saveToView.onSave", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn();
		const { onCreateView } = renderActions({
			createShortcut: ["⌥V"],
			saveToView: { onSave, shortcut: ["⌥S"] },
		});

		await user.click(screen.getByRole("button", { name: /Save/ }));

		const saveItem = await screen.findByRole("menuitem", {
			name: /Save to this view/,
		});
		expect(saveItem).toHaveTextContent("⌥S");
		const createItem = screen.getByRole("menuitem", {
			name: /Create new view…/,
		});
		expect(createItem).toHaveTextContent("⌥V");

		await user.click(saveItem);
		expect(onSave).toHaveBeenCalledTimes(1);
		expect(onCreateView).not.toHaveBeenCalled();
	});

	it("fires onCreateView from the dropdown's create item", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn();
		const { onCreateView } = renderActions({
			saveToView: { onSave },
		});

		await user.click(screen.getByRole("button", { name: /Save/ }));
		await user.click(
			await screen.findByRole("menuitem", { name: /Create new view…/ }),
		);

		expect(onCreateView).toHaveBeenCalledTimes(1);
		expect(onSave).not.toHaveBeenCalled();
	});
});
