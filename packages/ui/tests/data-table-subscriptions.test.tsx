import {
	DataTable,
	DataTableColumnHeader,
	DataTablePagination,
	dataTableFeatures,
	type DataTableColumnDef,
} from "@geonosis/ui/data-table";
import {
	type PaginationState,
	type SortingState,
	useTable,
} from "@tanstack/react-table";
import { act, render, screen } from "@testing-library/react";
import { type ComponentProps, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The pagination bar's memo boundary is internal, so count renders of
// a leaf it owns: the bar mounts its two page buttons on every render
// and none when it bails out.
const counts = vi.hoisted(() => ({ header: 0, button: 0 }));

vi.mock("@geonosis/ui/button", async (importOriginal) => {
	const original = await importOriginal<typeof import("../src/ui/button")>();
	return {
		...original,
		Button: (props: ComponentProps<typeof original.Button>) => {
			counts.button += 1;
			return <original.Button {...props} />;
		},
	};
});

interface Row {
	id: string;
	name: string;
}

const rows: Row[] = [
	{ id: "row-a", name: "Alice" },
	{ id: "row-b", name: "Bob" },
];

interface Controls {
	setSorting: (next: SortingState) => void;
	setPagination: (next: PaginationState) => void;
}

function Probe({ expose }: { expose: (controls: Controls) => void }) {
	const [sorting, setSorting] = useState<SortingState>([]);
	const [pagination, setPagination] = useState<PaginationState>({
		pageIndex: 0,
		pageSize: 1,
	});
	expose({ setSorting, setPagination });

	const [columns] = useState<DataTableColumnDef<Row>[]>(() => [
		{
			id: "name",
			accessorKey: "name",
			header: ({ column }) => {
				counts.header += 1;
				return <DataTableColumnHeader column={column} title="Name" />;
			},
		},
	]);

	const table = useTable<typeof dataTableFeatures, Row>({
		features: dataTableFeatures,
		data: rows,
		columns,
		rowCount: rows.length,
		manualSorting: true,
		manualPagination: true,
		state: { sorting, pagination },
		onSortingChange: (updater) =>
			setSorting(typeof updater === "function" ? updater(sorting) : updater),
		onPaginationChange: (updater) =>
			setPagination(
				typeof updater === "function" ? updater(pagination) : updater,
			),
	});

	return (
		<>
			<DataTable table={table} />
			<DataTablePagination table={table} resourceLabel="rows" />
		</>
	);
}

function mount(): Controls {
	const exposed: { controls?: Controls } = {};
	render(
		<Probe
			expose={(controls) => {
				exposed.controls = controls;
			}}
		/>,
	);
	if (!exposed.controls) throw new Error("Probe did not mount");
	return exposed.controls;
}

describe("DataTable fine-grained subscriptions", () => {
	beforeEach(() => {
		counts.header = 0;
		counts.button = 0;
	});

	it("re-renders the header on its own sort change", () => {
		const controls = mount();
		const before = counts.header;
		act(() => controls.setSorting([{ id: "name", desc: true }]));
		expect(counts.header).toBeGreaterThan(before);
		expect(screen.getByRole("columnheader")).toHaveAttribute(
			"aria-sort",
			"descending",
		);
	});

	it("leaves the header alone on a page change", () => {
		const controls = mount();
		const before = counts.header;
		act(() => controls.setPagination({ pageIndex: 1, pageSize: 1 }));
		expect(screen.getByText("2–2 of 2 rows")).toBeInTheDocument();
		expect(counts.header).toBe(before);
	});

	it("leaves the pagination bar alone on a sort change", () => {
		const controls = mount();
		expect(screen.getByText("1–1 of 2 rows")).toBeInTheDocument();
		const before = counts.button;
		act(() => controls.setSorting([{ id: "name", desc: false }]));
		expect(counts.button).toBe(before);
	});

	it("re-renders the pagination bar on a page change", () => {
		const controls = mount();
		const before = counts.button;
		act(() => controls.setPagination({ pageIndex: 1, pageSize: 1 }));
		expect(counts.button).toBeGreaterThan(before);
		expect(screen.getByText("2–2 of 2 rows")).toBeInTheDocument();
	});
});
