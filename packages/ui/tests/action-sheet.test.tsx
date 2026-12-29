import {
	ActionMenuItem,
	ActionMenuSeparator,
	ActionMenuSub,
	ItemMenus,
	ItemMenuTrigger,
} from "@geonosis/ui/components/action-menu";
import { setupViewport } from "@geonosis/ui/testing/viewport";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

interface Item {
	id: string;
	name: string;
}

const ITEMS: readonly Item[] = [{ id: "a", name: "Alpha" }];

function renderList() {
	const onEdit = vi.fn();
	const onCopy = vi.fn();
	render(
		<ItemMenus
			items={ITEMS}
			getId={(item) => item.id}
			title={(item) => item.name}
			actions={() => (
				<>
					<ActionMenuItem onClick={onEdit}>Edit</ActionMenuItem>
					<ActionMenuSub label="Copy">
						<ActionMenuItem onClick={onCopy}>Copy id</ActionMenuItem>
					</ActionMenuSub>
					<ActionMenuSeparator />
					<ActionMenuItem variant="destructive">Delete</ActionMenuItem>
				</>
			)}
			contextMenu={{
				trigger: <ul data-testid="list" />,
				idAttribute: "data-item-id",
			}}
		>
			<li data-item-id="a" data-testid="row">
				<ItemMenuTrigger id="a" />
			</li>
		</ItemMenus>,
	);
	return { onEdit, onCopy };
}

async function openRowMenu(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: "Open menu" }));
	return screen.findByRole("dialog", { name: "Alpha" });
}

async function expectNoSheet() {
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

describe("ItemMenus on a phone", () => {
	setupViewport({ initial: "mobile" });

	it("opens the row menu as a sheet of buttons titled with the item", async () => {
		const user = userEvent.setup();
		renderList();

		const sheet = await openRowMenu(user);

		expect(screen.queryByRole("menu")).toBeNull();
		expect(within(sheet).getByRole("button", { name: "Edit" })).toBeVisible();
		expect(
			within(sheet).getByRole("button", { name: "Delete" }),
		).toHaveAttribute("data-variant", "destructive");
	});

	it("runs an item, then closes the sheet", async () => {
		const user = userEvent.setup();
		const { onEdit } = renderList();
		const sheet = await openRowMenu(user);

		await user.click(within(sheet).getByRole("button", { name: "Edit" }));

		expect(onEdit).toHaveBeenCalledOnce();
		await expectNoSheet();
	});

	it("opens a submenu on top, and Escape closes only the submenu", async () => {
		const user = userEvent.setup();
		renderList();
		const sheet = await openRowMenu(user);

		await user.click(within(sheet).getByRole("button", { name: "Copy" }));
		await screen.findByRole("dialog", { name: "Copy" });
		await user.keyboard("{Escape}");

		await waitFor(() =>
			expect(screen.queryByRole("dialog", { name: "Copy" })).toBeNull(),
		);
		expect(screen.getByRole("dialog", { name: "Alpha" })).toBeVisible();
	});

	it("closes every sheet after a submenu item runs", async () => {
		const user = userEvent.setup();
		const { onCopy } = renderList();
		const sheet = await openRowMenu(user);
		await user.click(within(sheet).getByRole("button", { name: "Copy" }));
		const submenu = await screen.findByRole("dialog", { name: "Copy" });

		await user.click(within(submenu).getByRole("button", { name: "Copy id" }));

		expect(onCopy).toHaveBeenCalledOnce();
		await expectNoSheet();
	});

	it("keeps the list container and opens no right-click menu", () => {
		renderList();

		expect(screen.getByTestId("list")).toContainElement(
			screen.getByTestId("row"),
		);
		fireEvent.contextMenu(screen.getByTestId("row"));

		expect(screen.queryByRole("menu")).toBeNull();
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});
