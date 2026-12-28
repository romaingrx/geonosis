import { ActionMenuItem } from "@geonosis/ui/components/action-menu";
import {
	ViewSwitcher,
	type ViewSwitcherItem,
	type ViewSwitcherProps,
} from "@geonosis/ui/data-table/views";
import { TooltipProvider } from "@geonosis/ui/tooltip";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

const ITEMS: ReadonlyArray<ViewSwitcherItem> = [
	{ id: "v1", name: "Urgent issues", section: "My views" },
	{ id: "v2", name: "Team triage", section: "Presets" },
	{ id: "v3", name: "Recent uploads", section: "My views" },
];

function Controlled(props: Omit<ViewSwitcherProps, "open" | "onOpenChange">) {
	const [open, setOpen] = useState(false);
	return <ViewSwitcher open={open} onOpenChange={setOpen} {...props} />;
}

function renderSwitcher(
	props?: Partial<Omit<ViewSwitcherProps, "open" | "onOpenChange">>,
) {
	const onSelect = vi.fn();
	render(
		<TooltipProvider>
			<Controlled items={ITEMS} onSelect={onSelect} {...props} />
		</TooltipProvider>,
	);
	return { onSelect };
}

async function openSwitcher(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: "Views" }));
	const search = await screen.findByLabelText("Find view");
	await waitFor(() => expect(search).toHaveFocus());
}

function findReason() {
	return screen.findByRole("dialog", {
		description: "Reload the page to open this view.",
	});
}

describe("ViewSwitcher", () => {
	it("groups items under section headings in first-occurrence order", async () => {
		const user = userEvent.setup();
		renderSwitcher();
		await openSwitcher(user);

		const [myViews, presets, ...rest] = screen.getAllByRole("group");
		if (myViews === undefined) throw new Error("Expected a My views group.");
		expect(myViews).toHaveAccessibleName("My views");
		expect(presets).toHaveAccessibleName("Presets");
		expect(rest).toEqual([]);

		// "Recent uploads" appears third in `items` but clusters back into
		// the first "My views" group.
		expect(within(myViews).getByText("Recent uploads")).toBeInTheDocument();
	});

	it("marks the active row with data-active and a check", async () => {
		const user = userEvent.setup();
		renderSwitcher({ activeId: "v2" });
		await openSwitcher(user);

		const activeRow = screen.getByRole("option", { name: /Team triage/ });
		expect(activeRow).toHaveAttribute("data-active", "true");
		expect(activeRow.querySelector("svg.lucide-check")).not.toBeNull();

		const otherRow = screen.getByRole("option", { name: /Urgent issues/ });
		expect(otherRow).not.toHaveAttribute("data-active");
		expect(otherRow.querySelector("svg.lucide-check")).toBeNull();
	});

	it("fires onSelect with the item id and closes the popover", async () => {
		const user = userEvent.setup();
		const { onSelect } = renderSwitcher();
		await openSwitcher(user);

		await user.click(screen.getByRole("option", { name: /Team triage/ }));

		expect(onSelect).toHaveBeenCalledExactlyOnceWith("v2");
		expect(screen.queryByLabelText("Find view")).not.toBeInTheDocument();
	});

	it("highlights the first view on open, and Enter selects it", async () => {
		const user = userEvent.setup();
		const { onSelect } = renderSwitcher();
		await openSwitcher(user);

		expect(
			screen.getByRole("option", { name: /Urgent issues/ }),
		).toHaveAttribute("data-highlighted");
		await user.keyboard("{Enter}");

		expect(onSelect).toHaveBeenCalledExactlyOnceWith("v1");
	});

	it("does not select invalid rows and explains why in an infotip", async () => {
		const user = userEvent.setup();
		const { onSelect } = renderSwitcher({
			items: [
				{ id: "v9", name: "Old payload", section: "My views", invalid: true },
			],
		});
		await openSwitcher(user);

		await user.click(screen.getByRole("option", { name: /Old payload/ }));
		expect(onSelect).not.toHaveBeenCalled();
		// Not closed either — the row is inert.
		expect(screen.getByLabelText("Find view")).toBeInTheDocument();

		await user.hover(screen.getByRole("button", { name: "Old payload" }));
		const reason = await screen.findByRole("dialog", {
			description: "Reload the page to open this view.",
		});
		expect(reason).toBeInTheDocument();
	});

	describe("the invalid-row reason from the keyboard", () => {
		const MIXED: ReadonlyArray<ViewSwitcherItem> = [
			{ id: "v1", name: "Urgent issues", section: "My views" },
			{ id: "v9", name: "Old payload", section: "My views", invalid: true },
		];

		async function focusReasonTrigger() {
			const user = userEvent.setup();
			const { onSelect } = renderSwitcher({ items: MIXED });
			await openSwitcher(user);
			await user.tab();
			const trigger = screen.getByRole("button", { name: "Old payload" });
			expect(trigger).toHaveFocus();
			return { user, onSelect, trigger };
		}

		it("reaches the invalid row with the arrows, and Enter on it selects nothing", async () => {
			const user = userEvent.setup();
			const { onSelect } = renderSwitcher({ items: MIXED });
			await openSwitcher(user);
			await user.keyboard("{ArrowDown}");

			expect(
				screen.getByRole("option", { name: /Old payload/ }),
			).toHaveAttribute("data-highlighted");
			await user.keyboard("{Enter}");

			expect(onSelect).not.toHaveBeenCalled();
			expect(screen.getByLabelText("Find view")).toBeInTheDocument();
		});

		it("opens on Enter and selects nothing", async () => {
			const { user, onSelect } = await focusReasonTrigger();
			await user.keyboard("{Enter}");

			expect(await findReason()).toBeInTheDocument();
			expect(onSelect).not.toHaveBeenCalled();
		});

		it("selects nothing on Enter in the open popup", async () => {
			const { user, onSelect } = await focusReasonTrigger();
			await user.keyboard("{Enter}");
			await waitFor(async () => expect(await findReason()).toHaveFocus());

			await user.keyboard("{Enter}");

			expect(onSelect).not.toHaveBeenCalled();
			expect(screen.getByLabelText("Find view")).toBeInTheDocument();
		});

		it("closes on Escape in the popup and gives the focus back to the trigger", async () => {
			const { user, trigger } = await focusReasonTrigger();
			await user.keyboard("{Enter}");
			await waitFor(async () => expect(await findReason()).toHaveFocus());

			await user.keyboard("{Escape}");

			await waitFor(() =>
				expect(
					screen.queryByRole("dialog", {
						description: "Reload the page to open this view.",
					}),
				).not.toBeInTheDocument(),
			);
			expect(trigger).toHaveFocus();
			expect(screen.getByLabelText("Find view")).toBeInTheDocument();
		});

		it("lets Escape on the trigger close the switcher", async () => {
			const { user } = await focusReasonTrigger();

			await user.keyboard("{Escape}");

			await waitFor(() =>
				expect(screen.queryByLabelText("Find view")).not.toBeInTheDocument(),
			);
		});
	});

	it("shows skeleton rows while loading", async () => {
		const user = userEvent.setup();
		renderSwitcher({ items: [], isLoading: true });
		await openSwitcher(user);

		const skeletons = document.querySelectorAll('[data-slot="skeleton"]');
		expect(skeletons.length).toBeGreaterThanOrEqual(2);
	});

	it("shows the empty-state copy", async () => {
		const user = userEvent.setup();
		renderSwitcher({ items: [] });
		await openSwitcher(user);

		expect(screen.getByText("No saved views yet")).toBeInTheDocument();
		expect(
			screen.getByText("Filter the table, then save it as a view."),
		).toBeInTheDocument();
	});

	it("shows the error row whose retry button fires onRetry", async () => {
		const user = userEvent.setup();
		const onRetry = vi.fn();
		renderSwitcher({ items: [], error: true, onRetry });
		await openSwitcher(user);

		expect(screen.getByRole("alert")).toHaveTextContent(
			/could not load views/i,
		);
		await user.click(screen.getByRole("button", { name: "Retry" }));
		expect(onRetry).toHaveBeenCalledTimes(1);
	});

	it("renders itemActions per row without triggering onSelect", async () => {
		const user = userEvent.setup();
		const onRename = vi.fn<(id: string) => void>();
		const { onSelect } = renderSwitcher({
			itemActions: (item) => (
				<ActionMenuItem onClick={() => onRename(item.id)}>
					Rename
				</ActionMenuItem>
			),
		});
		await openSwitcher(user);

		const triggers = screen.getAllByRole("button", { name: "View actions" });
		expect(triggers).toHaveLength(ITEMS.length);

		const [first] = triggers;
		if (first === undefined)
			throw new Error("Expected a View actions trigger.");
		await user.click(first);
		expect(onSelect).not.toHaveBeenCalled();

		await user.click(await screen.findByRole("menuitem", { name: "Rename" }));
		expect(onRename).toHaveBeenCalledExactlyOnceWith("v1");
		expect(onSelect).not.toHaveBeenCalled();
	});

	it("runs a row action on Enter and picks no view", async () => {
		const user = userEvent.setup();
		const onRename = vi.fn<(id: string) => void>();
		const { onSelect } = renderSwitcher({
			itemActions: (item) => (
				<ActionMenuItem onClick={() => onRename(item.id)}>
					Rename
				</ActionMenuItem>
			),
		});
		await openSwitcher(user);
		await user.tab();
		expect(
			screen.getAllByRole("button", { name: "View actions" })[0],
		).toHaveFocus();
		// The pointer highlights another row, which Enter in the list picks.
		const other = screen.getByRole("option", { name: /Team triage/ });
		await user.hover(other);
		expect(other).toHaveAttribute("data-highlighted");

		await user.keyboard("{Enter}");
		await waitFor(() =>
			expect(screen.getByRole("menuitem", { name: "Rename" })).toHaveFocus(),
		);
		await user.keyboard("{Enter}");

		expect(onRename).toHaveBeenCalledExactlyOnceWith("v1");
		expect(onSelect).not.toHaveBeenCalled();
	});

	it("renders itemActions on invalid rows so delete stays reachable", async () => {
		const user = userEvent.setup();
		renderSwitcher({
			items: [
				{ id: "v9", name: "Old payload", section: "My views", invalid: true },
			],
			itemActions: () => <ActionMenuItem>Delete</ActionMenuItem>,
		});
		await openSwitcher(user);

		expect(
			screen.getByRole("button", { name: "View actions" }),
		).toBeInTheDocument();
	});
});
