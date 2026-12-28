import { ActionMenuItem } from "@geonosis/ui/components/action-menu";
import {
	DataTable,
	rowActionsColumn,
	dataTableFeatures,
	type DataTableColumnDef,
} from "@geonosis/ui/data-table";
import { overlayStack } from "@geonosis/ui/overlay-layer";
import { getRow, rowLink } from "@geonosis/ui/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { NoValue } from "@geonosis/ui/value";
import { useTable } from "@tanstack/react-table";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, onTestFinished, vi } from "vitest";

interface Row {
	id: string;
	name: string;
	kind?: string;
	tag?: string;
}

const columns: DataTableColumnDef<Row>[] = [
	{ id: "name", accessorKey: "name", header: "Name" },
	{ id: "id", accessorKey: "id", header: "Id" },
];

const rows: [Row, Row] = [
	{ id: "row-a", name: "Alice" },
	{ id: "row-b", name: "Bob" },
];

function Probe({ withRowId }: { withRowId?: boolean }) {
	const table = useTable<typeof dataTableFeatures, Row>({
		features: dataTableFeatures,
		data: rows,
		columns,
		...(withRowId && { getRowId: (r: Row) => r.id }),
	});
	return <DataTable table={table} />;
}

const rowName = (row: Row) => row.name;

function LinkProbe({
	linkColumns = columns,
	rowTitle = rowName,
}: {
	linkColumns?: DataTableColumnDef<Row>[];
	rowTitle?: ((row: Row) => string) | null;
}) {
	const table = useTable<typeof dataTableFeatures, Row>({
		features: dataTableFeatures,
		data: rows,
		columns: linkColumns,
		getRowId: (r: Row) => r.id,
		...(rowTitle !== null && { meta: { rowTitle } }),
	});
	return (
		<DataTable
			table={table}
			rowLink={(row, { children, ...props }) => (
				<a href={`/rows/${row.id}`} {...props}>
					{children}
				</a>
			)}
		/>
	);
}

const pinnedColumns: DataTableColumnDef<Row>[] = [
	{ id: "name", accessorKey: "name", header: "Name", size: 120 },
	{ id: "id", accessorKey: "id", header: "Id", size: 90 },
];

function PinProbe() {
	const table = useTable<typeof dataTableFeatures, Row>({
		features: dataTableFeatures,
		data: rows,
		columns: pinnedColumns,
		getRowId: (r: Row) => r.id,
		enableColumnPinning: true,
		initialState: { columnPinning: { start: ["name", "id"], end: [] } },
	});
	return <DataTable table={table} />;
}

const endPinnedColumns: DataTableColumnDef<Row>[] = [
	{ id: "name", accessorKey: "name", header: "Name", size: 120 },
	{ id: "kind", accessorKey: "kind", header: "Kind", size: 60 },
	{ id: "tag", accessorKey: "tag", header: "Tag", size: 40 },
];

const endRows: Row[] = [{ id: "row-a", name: "Alice", kind: "a", tag: "t-a" }];

function EndPinProbe() {
	const table = useTable<typeof dataTableFeatures, Row>({
		features: dataTableFeatures,
		data: endRows,
		columns: endPinnedColumns,
		getRowId: (r: Row) => r.id,
		enableColumnPinning: true,
		initialState: { columnPinning: { start: ["name"], end: ["kind", "tag"] } },
	});
	return <DataTable table={table} />;
}

describe("DataTable", () => {
	it("has no axe violations", async () => {
		const { container } = render(<Probe withRowId />);
		await expectNoAxeViolations(container);
	});

	it("has no axe violations with row links", async () => {
		const { container } = render(<LinkProbe />);
		await expectNoAxeViolations(container);
	});

	it("emits a stable `data-row-id` attribute on every rendered row", () => {
		// `data-row-id` is the contract test helpers
		// (`packages/ui/src/testing/data-table.ts`) rely on for scoping
		// queries — a typo or accidental rename here silently breaks
		// every list-page test that uses `getRow(id)`. Lock it down.
		render(<Probe withRowId />);

		const rowA = document.querySelector('[data-row-id="row-a"]');
		const rowB = document.querySelector('[data-row-id="row-b"]');
		expect(rowA).not.toBeNull();
		expect(rowB).not.toBeNull();
		expect(within(rowA as HTMLElement).getByText("Alice")).toBeInTheDocument();
		expect(within(rowB as HTMLElement).getByText("Bob")).toBeInTheDocument();
	});

	it("gives each cell of a `rowLink` row an anchor to the same target", () => {
		// One anchor cannot span a `<tr>`, so every cell carries its own —
		// that is what makes the whole row a real link: preload on hover,
		// cmd-click, and "copy link address" over any column.
		render(<LinkProbe />);

		const anchors = getRow("row-a").querySelectorAll("a");
		expect(anchors).toHaveLength(2);
		for (const anchor of anchors) {
			expect(anchor).toHaveAttribute("href", "/rows/row-a");
		}
	});

	it("gives a `rowLink` row one named link and one tab stop, on its first cell", () => {
		render(<LinkProbe />);

		const [link, overlay] = getRow("row-a").querySelectorAll("a");
		expect(within(getRow("row-a")).getAllByRole("link")).toEqual([link]);
		expect(link).toHaveAccessibleName("Alice");
		expect(link).toBeEmptyDOMElement();
		expect(link?.closest("td")).toHaveTextContent("Alice");
		expect(link).toHaveAttribute("tabindex", "0");
		expect(overlay).toHaveAttribute("aria-hidden", "true");
		expect(overlay).toHaveAttribute("tabindex", "-1");
		expect(overlay).toBeEmptyDOMElement();
	});

	it("names the row link from the row title, and passes axe with empty cells", async () => {
		const { container } = render(
			<LinkProbe
				linkColumns={[
					{ id: "empty", header: "Empty", cell: () => <NoValue /> },
					...columns,
					{ id: "blank", header: "Blank", cell: () => <NoValue /> },
				]}
				rowTitle={(row) => `Row of ${row.name}`}
			/>,
		);

		expect(rowLink("row-a")).toHaveAccessibleName("Row of Alice");
		await expectNoAxeViolations(container);
	});

	it("puts the tab stop on the first linked cell when the first cell opts out", () => {
		render(
			<LinkProbe
				linkColumns={[
					{
						id: "name",
						accessorKey: "name",
						header: "Name",
						meta: { rowLink: false },
					},
					{ id: "id", accessorKey: "id", header: "Id" },
				]}
			/>,
		);

		const links = within(getRow("row-a")).getAllByRole("link");
		expect(links).toHaveLength(1);
		expect(links[0]).toHaveAttribute("tabindex", "0");
	});

	it.each([
		["no row title", null, /must set `meta.rowTitle`/],
		["an empty row title", () => "", /must have a name/],
	] as const)("throws on a `rowLink` table with %s", (_, rowTitle, message) => {
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		onTestFinished(() => consoleError.mockRestore());
		expect(() => render(<LinkProbe rowTitle={rowTitle} />)).toThrow(message);
	});

	it("falls back to the row index when no `getRowId` is supplied", () => {
		// TanStack Table seeds row.id from the index when `getRowId` isn't
		// provided. The `data-row-id` mirrors that, so consumers without a
		// stable accessor still get a deterministic per-row attribute.
		render(<Probe />);
		expect(screen.getByText("Alice").closest("tr")).toHaveAttribute(
			"data-row-id",
			"0",
		);
		expect(screen.getByText("Bob").closest("tr")).toHaveAttribute(
			"data-row-id",
			"1",
		);
	});

	it("offsets each pinned column by the total width before it", () => {
		// The sticky seam is a hand-computed pixel contract: every
		// pinned column carries the cumulative width of its left
		// neighbours as an inline offset. Lock the numbers down so an
		// upstream offset-algorithm change surfaces here first.
		render(<PinProbe />);

		const nameHeader = screen.getByText("Name").closest("th");
		const idHeader = screen.getByText("Id").closest("th");
		expect(nameHeader).toHaveStyle({ left: "0px" });
		expect(idHeader).toHaveStyle({ left: "120px" });

		const nameCell = within(getRow("row-a")).getByText("Alice");
		const idCell = within(getRow("row-a")).getByText("row-a");
		expect(nameCell.closest("td")).toHaveStyle({ left: "0px" });
		expect(idCell.closest("td")).toHaveStyle({ left: "120px" });
	});

	it("offsets end-pinned columns by the total width after them", () => {
		// Mirrors the start-side contract: an end-pinned column carries
		// the cumulative width of the pinned columns between it and the
		// table edge as its inline `right` offset.
		render(<EndPinProbe />);

		const kindHeader = screen.getByText("Kind").closest("th");
		const tagHeader = screen.getByText("Tag").closest("th");
		expect(kindHeader).toHaveStyle({ right: "40px" });
		expect(tagHeader).toHaveStyle({ right: "0px" });

		const kindCell = screen.getByText("a").closest("td");
		expect(kindCell).toHaveStyle({ right: "40px" });
	});

	it("bounds an unpinned no-width column with the default max-width", () => {
		// Read against `meta.userWidth`, not `columnDef.size` — TanStack
		// defaults the latter to 150 on its own.
		render(<Probe withRowId />);
		const cell = within(getRow("row-a")).getByText("Alice").closest("td");
		expect(cell).toHaveStyle({ maxWidth: "320px" });
	});

	it("honours a user width hint as the column's max-width", () => {
		const sizedColumns: DataTableColumnDef<Row>[] = [
			{
				id: "name",
				accessorKey: "name",
				header: "Name",
				meta: { userWidth: 200 },
			},
		];
		function SizedProbe() {
			const table = useTable<typeof dataTableFeatures, Row>({
				features: dataTableFeatures,
				data: rows,
				columns: sizedColumns,
				getRowId: (r: Row) => r.id,
			});
			return <DataTable table={table} />;
		}
		render(<SizedProbe />);
		const cell = within(getRow("row-a")).getByText("Alice").closest("td");
		expect(cell).toHaveStyle({ maxWidth: "200px" });
	});

	it("wraps cell content in a truncating block by default", () => {
		render(<Probe withRowId />);
		const cell = within(getRow("row-a")).getByText("Alice").closest("td");
		const wrapper = cell?.firstElementChild;
		expect(wrapper).not.toBeNull();
		expect(wrapper).toHaveClass("truncate");
		expect(wrapper?.textContent).toBe("Alice");
	});

	it("skips the truncating wrapper when the column opts out", () => {
		const chipColumns: DataTableColumnDef<Row>[] = [
			{
				id: "name",
				accessorKey: "name",
				header: "Name",
				cell: ({ row }) => (
					<span className="flex flex-wrap gap-1" data-testid="chip-cell">
						<span>{row.original.name}</span>
					</span>
				),
				meta: { truncate: false },
			},
		];
		function ChipProbe() {
			const table = useTable<typeof dataTableFeatures, Row>({
				features: dataTableFeatures,
				data: rows,
				columns: chipColumns,
				getRowId: (r: Row) => r.id,
			});
			return <DataTable table={table} />;
		}
		render(<ChipProbe />);
		const cell = within(getRow("row-a")).getByTestId("chip-cell").closest("td");
		expect(cell?.firstElementChild).not.toHaveClass("truncate");
		expect(cell?.firstElementChild?.tagName).toBe("SPAN");
	});

	it("keeps width/minWidth/maxWidth on pinned columns", () => {
		// Regression guard on the sticky-cell contract: pinned columns
		// must hold their rendered width so the sticky offset math stays
		// pixel-accurate — max-width alone is not enough.
		render(<PinProbe />);
		const nameCell = within(getRow("row-a")).getByText("Alice").closest("td");
		expect(nameCell).toHaveStyle({
			width: "120px",
			minWidth: "120px",
			maxWidth: "120px",
		});
	});

	it("bounds an unpinned no-width header with the default max-width", () => {
		render(<Probe withRowId />);
		const header = screen.getByText("Name").closest("th");
		expect(header).toHaveStyle({ maxWidth: "320px" });
	});

	it("keeps the first column in view when no column is pinned", () => {
		render(<Probe withRowId />);

		expect(screen.getByText("Name").closest("th")).toHaveClass("sticky");
		expect(screen.getByText("Id").closest("th")).not.toHaveClass("sticky");
		const cell = within(getRow("row-a")).getByText("Alice").closest("td");
		expect(cell).toHaveClass("sticky");
		expect(cell).toHaveStyle({ left: "0px" });
	});
});

const menuColumns = [...columns, rowActionsColumn<Row>()];

function MenuProbe({
	data = rows,
	linked = false,
}: {
	data?: Row[];
	linked?: boolean;
}) {
	const table = useTable<typeof dataTableFeatures, Row>({
		features: dataTableFeatures,
		data,
		columns: menuColumns,
		getRowId: (r: Row) => r.id,
		meta: {
			rowActions: (row: Row) =>
				row.id === "row-a" ? (
					<ActionMenuItem>Edit {row.name}</ActionMenuItem>
				) : null,
			rowTitle: (row: Row) => row.name,
		},
	});
	return (
		<DataTable
			table={table}
			rowLink={
				linked
					? (row, { children, ...props }) => (
							<a href={`/rows/${row.id}`} {...props}>
								{children}
							</a>
						)
					: undefined
			}
		/>
	);
}

function menuLayers(): string[] {
	return overlayStack.getState().layers.map((layer) => layer.kind);
}

describe("DataTable row menus", () => {
	it("has no axe violations with a row menu open", async () => {
		const user = userEvent.setup();
		const { container } = render(<MenuProbe linked />);
		await expectNoAxeViolations(container);

		await user.click(
			within(getRow("row-a")).getByRole("button", { name: "Open menu" }),
		);

		await expectNoAxeViolations(await screen.findByRole("menu"));
	});

	it("opens the menu of the row whose trigger was pressed", async () => {
		const user = userEvent.setup();
		render(<MenuProbe />);

		expect(
			within(getRow("row-b")).queryByRole("button", { name: "Open menu" }),
		).toBeNull();
		await user.click(
			within(getRow("row-a")).getByRole("button", { name: "Open menu" }),
		);

		expect(
			await screen.findByRole("menuitem", { name: "Edit Alice" }),
		).toBeInTheDocument();
		expect(menuLayers()).toEqual(["menu"]);
		await user.keyboard("{Escape}");
		await waitFor(() => expect(menuLayers()).toEqual([]));
	});

	it("opens the context menu of the right-clicked row", async () => {
		render(<MenuProbe />);

		fireEvent.contextMenu(within(getRow("row-a")).getByText("Alice"));

		expect(
			await screen.findByRole("menuitem", { name: "Edit Alice" }),
		).toBeInTheDocument();
		expect(menuLayers()).toEqual(["menu"]);
	});

	it("closes the dropdown when its row leaves the table", async () => {
		const user = userEvent.setup();
		const { rerender } = render(<MenuProbe />);
		await user.click(
			within(getRow("row-a")).getByRole("button", { name: "Open menu" }),
		);
		await screen.findByRole("menuitem", { name: "Edit Alice" });

		rerender(<MenuProbe data={[rows[1]]} />);

		await waitFor(() => expect(menuLayers()).toEqual([]));
	});

	it("closes the context menu when its row leaves the table", async () => {
		const { rerender } = render(<MenuProbe />);
		fireEvent.contextMenu(within(getRow("row-a")).getByText("Alice"));
		await screen.findByRole("menuitem", { name: "Edit Alice" });

		rerender(<MenuProbe data={[rows[1]]} />);

		await waitFor(() => expect(menuLayers()).toEqual([]));
	});

	it("keeps the trigger out of the row link, so a click opens the menu", () => {
		render(<MenuProbe linked />);

		const trigger = within(getRow("row-a")).getByRole("button", {
			name: "Open menu",
		});
		expect(trigger.closest("a")).toBeNull();
		expect(getRow("row-a").querySelectorAll("a")).toHaveLength(2);
	});

	it.each([
		[
			"context menu",
			() => {
				fireEvent.contextMenu(within(getRow("row-a")).getByText("Alice"));
				return Promise.resolve();
			},
		],
		[
			"dropdown",
			() =>
				userEvent
					.setup()
					.click(
						within(getRow("row-a")).getByRole("button", { name: "Open menu" }),
					),
		],
	])("keeps the table DOM valid while the %s is open", async (_, open) => {
		const consoleError = vi.spyOn(console, "error");
		onTestFinished(() => consoleError.mockRestore());
		render(<MenuProbe />);

		await open();
		await screen.findByRole("menuitem", { name: "Edit Alice" });

		expect(consoleError).not.toHaveBeenCalled();
	});

	it("opens no menu on a row without actions", () => {
		render(<MenuProbe />);

		fireEvent.contextMenu(within(getRow("row-b")).getByText("Bob"));

		expect(screen.queryByRole("menu")).toBeNull();
	});
});
