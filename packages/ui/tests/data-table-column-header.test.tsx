import {
	DataTable,
	DataTableColumnHeader,
	dataTableFeatures,
	type DataTableColumnDef,
} from "@geonosis/ui/data-table";
import { useTable } from "@tanstack/react-table";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

interface Row {
	id: string;
	name: string;
}

const rows: Row[] = [
	{ id: "row-a", name: "Alice" },
	{ id: "row-b", name: "Bob" },
];

const columns: DataTableColumnDef<Row>[] = [
	{
		id: "name",
		accessorKey: "name",
		header: ({ column }) => (
			<DataTableColumnHeader
				column={column}
				title="Name"
				info="The legal name of the row."
			/>
		),
	},
];

function Probe() {
	const table = useTable<typeof dataTableFeatures, Row>({
		features: dataTableFeatures,
		data: rows,
		columns,
		initialState: { sorting: [{ id: "name", desc: true }] },
	});
	return <DataTable table={table} />;
}

async function openSortMenu() {
	const user = userEvent.setup();
	render(<Probe />);
	await user.click(screen.getByRole("button", { name: "Name options" }));
	await user.click(await screen.findByRole("menuitem", { name: "Sort by" }));
}

describe("DataTableColumnHeader", () => {
	it("marks the current sort direction as the checked radio item", async () => {
		await openSortMenu();

		expect(
			await screen.findByRole("menuitemradio", { name: "Descending" }),
		).toHaveAttribute("aria-checked", "true");
		expect(
			screen.getByRole("menuitemradio", { name: "Ascending" }),
		).toHaveAttribute("aria-checked", "false");
	});

	it("sorts by the radio item that the user picks", async () => {
		await openSortMenu();

		// In jsdom, user-event sees `pointer-events: none` on a Base UI
		// ancestor of the submenu and refuses the click.
		fireEvent.click(
			await screen.findByRole("menuitemradio", { name: "Ascending" }),
		);

		expect(
			screen.getByRole("button", { name: "Name options" }),
		).toHaveAttribute("data-sorted", "asc");
	});

	it("names the menu group with the info block", async () => {
		const user = userEvent.setup();
		render(<Probe />);

		await user.click(screen.getByRole("button", { name: "Name options" }));

		expect(
			await screen.findByRole("group", { name: "The legal name of the row." }),
		).toBeInTheDocument();
	});
});
