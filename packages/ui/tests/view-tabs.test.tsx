import { i18n } from "@geonosis/i18n";
import { ActionMenuItem } from "@geonosis/ui/components/action-menu";
import {
	VIEW_TAB_SKELETON_WIDTHS,
	type ViewTabItem,
	ViewTabs,
	type ViewTabsProps,
	INVALID_VIEW_REASON,
	VIEWS_LOAD_ERROR_MESSAGE,
} from "@geonosis/ui/data-table/views";
import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithTooltip } from "./fixtures/render";
import { findTooltip } from "./fixtures/tooltip";

const ITEMS: ReadonlyArray<ViewTabItem> = [
	{ id: "v1", name: "Active", description: "Currently running", shortcut: 2 },
	{ id: "v2", name: "Backlog", shortcut: 3 },
];

function renderTabs(props?: Partial<ViewTabsProps>) {
	const onSelect = vi.fn();
	const onSelectAll = vi.fn();
	renderWithTooltip(
		<ViewTabs
			items={ITEMS}
			allLabel="All items"
			allActive={false}
			onSelectAll={onSelectAll}
			onSelect={onSelect}
			{...props}
		/>,
	);
	return { onSelect, onSelectAll };
}

describe("ViewTabs", () => {
	it("renders the all chip and one chip per item inside a toolbar", () => {
		renderTabs();

		const toolbar = screen.getByRole("toolbar", { name: "Saved views" });
		expect(
			within(toolbar).getByRole("button", { name: "All items" }),
		).toBeInTheDocument();
		expect(
			within(toolbar).getByRole("button", { name: "Active" }),
		).toBeInTheDocument();
		expect(
			within(toolbar).getByRole("button", { name: "Backlog" }),
		).toBeInTheDocument();
	});

	it("takes one Tab stop and moves the focus between chips with the arrow keys", async () => {
		const user = userEvent.setup();
		renderTabs({ onCreate: vi.fn() });

		await user.tab();
		expect(screen.getByRole("button", { name: "All items" })).toHaveFocus();
		await user.keyboard("{ArrowRight}");
		expect(screen.getByRole("button", { name: "Active" })).toHaveFocus();
		await user.keyboard("{ArrowRight}{ArrowRight}");
		expect(screen.getByRole("button", { name: "All items" })).toHaveFocus();

		await user.tab();
		expect(screen.getByRole("button", { name: "New view" })).toHaveFocus();
	});

	it("marks the active item chip with aria-pressed and data-active", () => {
		renderTabs({ activeId: "v1" });

		const active = screen.getByRole("button", {
			name: "Active",
			pressed: true,
		});
		expect(active).toHaveAttribute("data-active", "true");
		expect(screen.getByRole("button", { name: "Backlog" })).toHaveAttribute(
			"aria-pressed",
			"false",
		);
		expect(screen.getByRole("button", { name: "All items" })).toHaveAttribute(
			"aria-pressed",
			"false",
		);
	});

	it("marks the all chip when allActive", () => {
		renderTabs({ allActive: true });

		expect(
			screen.getByRole("button", { name: "All items", pressed: true }),
		).toHaveAttribute("data-active", "true");
	});

	it("fires onSelect with the item id and onSelectAll from the all chip", async () => {
		const user = userEvent.setup();
		const { onSelect, onSelectAll } = renderTabs();

		await user.click(screen.getByRole("button", { name: "Backlog" }));
		expect(onSelect).toHaveBeenCalledExactlyOnceWith("v2");

		await user.click(screen.getByRole("button", { name: "All items" }));
		expect(onSelectAll).toHaveBeenCalledTimes(1);
	});

	it("still fires onSelect when the chip is already active", async () => {
		const user = userEvent.setup();
		const { onSelect } = renderTabs({ activeId: "v1" });

		await user.click(screen.getByRole("button", { name: "Active" }));
		expect(onSelect).toHaveBeenCalledExactlyOnceWith("v1");
	});

	it("does not select invalid chips and explains why in the tooltip", async () => {
		const user = userEvent.setup();
		const { onSelect } = renderTabs({
			items: [{ id: "v9", name: "Old payload", invalid: true }],
		});

		const chip = screen.getByRole("button", { name: "Old payload" });
		expect(chip).toHaveAttribute("data-invalid", "true");
		expect(chip).toHaveAttribute("aria-disabled", "true");
		expect(chip).toHaveAccessibleDescription(i18n._(INVALID_VIEW_REASON));

		// Hover before click — a tooltip does not reopen while the
		// pointer rests on a trigger it already clicked.
		await user.hover(chip);
		const tooltip = await findTooltip();
		expect(tooltip).toHaveTextContent(i18n._(INVALID_VIEW_REASON));

		await user.click(chip);
		expect(onSelect).not.toHaveBeenCalled();
	});

	it("shows name, description, and the kbd digit in the chip tooltip", async () => {
		const user = userEvent.setup();
		renderTabs();

		await user.hover(screen.getByRole("button", { name: "Active" }));
		const tooltip = await findTooltip();
		expect(tooltip).toHaveTextContent("Open Active");
		expect(tooltip).toHaveTextContent("Currently running");
		expect(within(tooltip).getByText("2")).toBeInTheDocument();
	});

	it("gives a screen reader the description, the summary, and the digit shortcut of a chip", () => {
		renderTabs({
			allShortcut: 1,
			itemSummary: (item) =>
				item.id === "v1" ? <span>Status is running</span> : null,
		});

		const active = screen.getByRole("button", { name: "Active" });
		expect(active).toHaveAccessibleDescription(
			"Currently running Status is running",
		);
		expect(active).toHaveAttribute("aria-keyshortcuts", "2");

		const backlog = screen.getByRole("button", { name: "Backlog" });
		expect(backlog).not.toHaveAttribute("aria-describedby");
		expect(screen.getByRole("button", { name: "All items" })).toHaveAttribute(
			"aria-keyshortcuts",
			"1",
		);
	});

	it("shows the all-chip tooltip with its shortcut", async () => {
		const user = userEvent.setup();
		renderTabs({ allShortcut: 1 });

		await user.hover(screen.getByRole("button", { name: "All items" }));
		const tooltip = await findTooltip();
		expect(tooltip).toHaveTextContent("Open All items");
		expect(within(tooltip).getByText("1")).toBeInTheDocument();
	});

	it("renders itemSummary inside the chip tooltip", async () => {
		const user = userEvent.setup();
		renderTabs({
			itemSummary: (item) => <span>{item.id} summary block</span>,
		});

		await user.hover(screen.getByRole("button", { name: "Backlog" }));
		const tooltip = await findTooltip();
		expect(tooltip).toHaveTextContent("v2 summary block");
	});

	it("hides the create button when onCreate is omitted", () => {
		renderTabs();
		expect(
			screen.queryByRole("button", { name: "New view" }),
		).not.toBeInTheDocument();
	});

	it("fires onCreate from the trailing create button", async () => {
		const user = userEvent.setup();
		const onCreate = vi.fn();
		renderTabs({ onCreate });

		await user.click(screen.getByRole("button", { name: "New view" }));
		expect(onCreate).toHaveBeenCalledTimes(1);
	});

	it("shows the all chip plus one skeleton chip per catalog width while loading", () => {
		renderTabs({ items: [], isLoading: true });

		const toolbar = screen.getByRole("toolbar", { name: "Saved views" });
		expect(
			within(toolbar).getByRole("button", { name: "All items" }),
		).toBeInTheDocument();
		expect(toolbar.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(
			VIEW_TAB_SKELETON_WIDTHS.length,
		);
	});

	it("shows the inline error whose retry button fires onRetry", async () => {
		const user = userEvent.setup();
		const onRetry = vi.fn();
		renderTabs({ items: [], error: true, onRetry });

		expect(
			screen.getByRole("button", { name: "All items" }),
		).toBeInTheDocument();
		const alert = screen.getByRole("alert");
		expect(alert).toHaveTextContent(i18n._(VIEWS_LOAD_ERROR_MESSAGE));
		expect(
			screen.getByRole("toolbar", { name: "Saved views" }),
		).not.toContainElement(alert);
		await user.click(screen.getByRole("button", { name: "Retry" }));
		expect(onRetry).toHaveBeenCalledTimes(1);
	});

	it("opens the context menu on right-click and renders itemMenu content", async () => {
		const user = userEvent.setup();
		const onRename = vi.fn<(id: string) => void>();
		const { onSelect } = renderTabs({
			itemMenu: (item) => (
				<ActionMenuItem onClick={() => onRename(item.id)}>
					Rename
				</ActionMenuItem>
			),
		});

		fireEvent.contextMenu(screen.getByRole("button", { name: "Active" }));
		await user.click(await screen.findByRole("menuitem", { name: "Rename" }));

		expect(onRename).toHaveBeenCalledExactlyOnceWith("v1");
		expect(onSelect).not.toHaveBeenCalled();
	});

	it("keeps the context menu reachable on invalid chips", async () => {
		renderTabs({
			items: [{ id: "v9", name: "Old payload", invalid: true }],
			itemMenu: () => <ActionMenuItem>Delete</ActionMenuItem>,
		});

		fireEvent.contextMenu(screen.getByRole("button", { name: "Old payload" }));
		expect(
			await screen.findByRole("menuitem", { name: "Delete" }),
		).toBeInTheDocument();
	});

	it("skips the context menu for chips whose itemMenu returns null", () => {
		renderTabs({ itemMenu: () => null });

		fireEvent.contextMenu(screen.getByRole("button", { name: "Active" }));
		expect(screen.queryByRole("menu")).not.toBeInTheDocument();
	});

	it("groups the create button and trailing slot in the end-of-row actions cluster, outside the toolbar", () => {
		renderTabs({
			onCreate: vi.fn(),
			trailing: <button type="button">Overflow menu</button>,
		});

		const toolbar = screen.getByRole("toolbar", { name: "Saved views" });
		const actions = toolbar.parentElement?.lastElementChild as HTMLElement;
		expect(actions).toHaveAttribute("data-slot", "view-tabs-actions");
		expect(toolbar).not.toContainElement(actions);
		expect(
			within(actions).getByRole("button", { name: "New view" }),
		).toBeInTheDocument();
		expect(
			within(actions).getByRole("button", { name: "Overflow menu" }),
		).toBeInTheDocument();
	});
});
