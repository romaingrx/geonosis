import {
	createHighlightStore,
	DataTable,
	type DataTableColumnDef,
	dataTableFeatures,
	SelectionScope,
	useCanStep,
	useHighlightCursor,
	useSelectedIds,
} from "@geonosis/ui/data-table";
import { getRow, rowLink } from "@geonosis/ui/testing";
import { useTable } from "@tanstack/react-table";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useLayoutEffect, useState } from "react";
import { describe, expect, it } from "vitest";

interface Row {
	id: string;
	name: string;
}

const ROWS: Row[] = ["a", "b", "c", "d", "e"].map((id) => ({
	id,
	name: id.toUpperCase(),
}));

const COLUMNS: DataTableColumnDef<Row>[] = [
	{ id: "name", accessorKey: "name", header: "Name" },
	{
		id: "note",
		header: "Note",
		cell: ({ row }) => <input aria-label={`Note of ${row.original.name}`} />,
		meta: { rowLink: false },
	},
];

const VIEW = { view: "all" };

/** `data` is `undefined` while the page shows no list yet. */
function Probe({ data }: { data: Row[] | undefined }) {
	const [store] = useState(createHighlightStore);
	const cursor = useHighlightCursor(store, VIEW);
	const canStep = useCanStep(cursor, "b");
	const selected = useSelectedIds(store, VIEW.view);
	const table = useTable<typeof dataTableFeatures, Row>({
		features: dataTableFeatures,
		data: data ?? [],
		columns: COLUMNS,
		getRowId: (row) => row.id,
		meta: { rowTitle: (row: Row) => row.name },
	});
	return (
		<>
			<output aria-label="Selected">
				{[...selected].toSorted().join(",")}
			</output>
			<output aria-label="Steps">
				{`previous: ${String(canStep.previous)}, next: ${String(canStep.next)}`}
			</output>
			{data !== undefined && (
				<SelectionScope selection={cursor.selection}>
					<DataTable
						table={table}
						highlight={cursor}
						empty={<p>No rows</p>}
						rowLink={(row, { children, ...props }) => (
							<a href={`/rows/${row.id}`} {...props}>
								{children}
							</a>
						)}
					/>
				</SelectionScope>
			)}
		</>
	);
}

const without = (...ids: string[]) =>
	ROWS.filter((row) => !ids.includes(row.id));

const checkbox = (name: string) =>
	screen.getByRole("checkbox", { name: `Select ${name}` });

const selected = () => screen.getByRole("status", { name: "Selected" });

const steps = () => screen.getByRole("status", { name: "Steps" });

describe("the selection of a rendered list", () => {
	it("marks the toggled rows, and clears them on Escape", async () => {
		const user = userEvent.setup();
		render(<Probe data={ROWS} />);

		await user.click(checkbox("A"));
		await user.click(checkbox("C"));
		expect(selected()).toHaveTextContent("a,c");
		expect(checkbox("C")).toBeChecked();
		expect(getRow("c")).toHaveAttribute("data-selected");

		await user.keyboard("{Escape}");
		expect(selected()).toBeEmptyDOMElement();
		expect(checkbox("C")).not.toBeChecked();
	});

	it("selects the rows from the last toggled row on a Shift click", async () => {
		const user = userEvent.setup();
		render(<Probe data={ROWS} />);

		await user.click(checkbox("B"));
		await user.keyboard("{Shift>}");
		await user.click(checkbox("D"));
		await user.keyboard("{/Shift}");

		expect(selected()).toHaveTextContent("b,c,d");
	});

	it("drops a row that leaves the list, which then comes back unselected", async () => {
		const user = userEvent.setup();
		const { rerender } = render(<Probe data={ROWS} />);
		await user.click(checkbox("A"));
		await user.click(checkbox("C"));

		rerender(<Probe data={without("a")} />);
		await waitFor(() => expect(selected()).toHaveTextContent(/^c$/));

		rerender(<Probe data={ROWS} />);
		expect(checkbox("A")).not.toBeChecked();
	});

	it("starts a Shift click from a row that the last click took out", async () => {
		const user = userEvent.setup();
		render(<Probe data={ROWS} />);
		await user.click(checkbox("A"));
		await user.click(checkbox("B"));
		await user.click(checkbox("B"));

		await user.keyboard("{Shift>}");
		await user.click(checkbox("D"));
		await user.keyboard("{/Shift}");

		expect(selected()).toHaveTextContent("a,b,c,d");
	});
});

describe("a list whose rows arrive later", () => {
	it.each([
		["an empty list", []],
		["no list", undefined],
	])("follows the rows after %s", async (_, before) => {
		const user = userEvent.setup();
		const { rerender } = render(<Probe data={before} />);
		expect(steps()).toHaveTextContent("previous: false, next: false");

		rerender(<Probe data={ROWS} />);
		await waitFor(() =>
			expect(steps()).toHaveTextContent("previous: true, next: true"),
		);
		await user.click(checkbox("A"));
		await user.click(checkbox("C"));
		rerender(<Probe data={without("a")} />);

		await waitFor(() => expect(selected()).toHaveTextContent(/^c$/));
	});

	it("drops the selection when the last row leaves", async () => {
		const user = userEvent.setup();
		const { rerender } = render(<Probe data={ROWS} />);
		await user.click(checkbox("A"));

		rerender(<Probe data={[]} />);

		await waitFor(() => expect(selected()).toBeEmptyDOMElement());
	});
});

describe("the cursor of a list that just mounted", () => {
	it.each([
		["a layout effect", useLayoutEffect],
		["an effect", useEffect],
	])("reaches the rows in %s", (_, useMountEffect) => {
		const results: unknown[] = [];
		function Page() {
			const [store] = useState(() => {
				const created = createHighlightStore();
				created.setState({ id: "b" });
				return created;
			});
			const cursor = useHighlightCursor(store, VIEW);
			useMountEffect(() => {
				results.push(cursor.step("b", "next"), cursor.focusHighlighted());
				cursor.selection?.selectAll();
				results.push(store.getState().selection?.ids.size);
			}, []);
			const { containerRef } = cursor;
			return (
				<div ref={containerRef}>
					{ROWS.map(({ id }) => (
						<div key={id} data-row-id={id}>
							<a href={`/rows/${id}`}>{id}</a>
						</div>
					))}
				</div>
			);
		}
		render(<Page />);

		expect(results).toEqual(["c", true, 5]);
		expect(rowLink("b")).toHaveFocus();
	});
});

describe("the pointer over a list", () => {
	it("moves the focus from one row link to the row under it", async () => {
		const user = userEvent.setup();
		render(<Probe data={ROWS} />);
		rowLink("a").focus();

		await user.pointer({
			target: rowLink("b"),
			coords: { clientX: 5, clientY: 5 },
		});

		expect(rowLink("b")).toHaveFocus();
	});

	it("leaves the focus in a text field of another row", async () => {
		const user = userEvent.setup();
		render(<Probe data={ROWS} />);
		const note = screen.getByRole("textbox", { name: "Note of A" });
		await user.click(note);

		await user.pointer({
			target: rowLink("b"),
			coords: { clientX: 5, clientY: 5 },
		});

		expect(getRow("b")).toHaveAttribute("data-state", "highlighted");
		expect(note).toHaveFocus();
	});
});
