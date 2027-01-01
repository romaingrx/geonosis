import { ActionMenuItem } from "@geonosis/ui/components/action-menu";
import {
	DataList,
	type DataListGroup,
	buildColumns,
	type EntityFieldSpec,
	dataTableFeatures,
	createHighlightStore,
	type HighlightStore,
	useHighlightCursor,
} from "@geonosis/ui/data-table";
import { getRow } from "@geonosis/ui/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { type ColumnVisibilityState, useTable } from "@tanstack/react-table";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ComponentProps, useState } from "react";
import { describe, expect, it, onTestFinished, vi } from "vitest";

interface Row {
	id: string;
	name: string;
	team: "red" | "blue";
}

const ROWS: Row[] = [
	{ id: "r1", name: "Alice", team: "red" },
	{ id: "b1", name: "Bob", team: "blue" },
	{ id: "r2", name: "Carol", team: "red" },
	{ id: "b2", name: "Dan", team: "blue" },
];

function byTeam(rows: ReadonlyArray<Row>): DataListGroup<Row>[] {
	return (["red", "blue"] as const).map((team) => ({
		id: team,
		title: `Team ${team}`,
		rows: rows.filter((row) => row.team === team),
		count: team === "red" ? 12 : undefined,
	}));
}

const FIELDS: ReadonlyArray<EntityFieldSpec<Row>> = [
	{
		id: "name",
		label: "Name",
		table: { cell: (row) => row.name },
		list: { place: "title", render: (row) => row.name },
	},
	{
		id: "team",
		label: "Team",
		table: { cell: (row) => row.team },
		list: { place: "meta", render: (row) => `${row.team} side` },
	},
];

const { columns: COLUMNS } = buildColumns({
	specs: FIELDS,
});

/** The row gives the link its class, its tab stop, and its content. */
function RowLink({ children, ...props }: ComponentProps<"a">) {
	return <a {...props}>{children}</a>;
}

const VIEW = "all";

const ALL_COLUMNS: ColumnVisibilityState = {};

function Probe({
	data = ROWS,
	groups = byTeam,
	columnVisibility = ALL_COLUMNS,
	store,
}: {
	data?: Row[];
	/** `null` for a list without groups. */
	groups?: ((rows: ReadonlyArray<Row>) => DataListGroup<Row>[]) | null;
	columnVisibility?: ColumnVisibilityState;
	store?: HighlightStore;
}) {
	const [ownStore] = useState(createHighlightStore);
	const cursor = useHighlightCursor(store ?? ownStore, { view: VIEW });
	const table = useTable<typeof dataTableFeatures, Row>({
		features: dataTableFeatures,
		data,
		columns: COLUMNS,
		state: { columnVisibility },
		getRowId: (row) => row.id,
		meta: {
			rowActions: (row: Row) =>
				row.id === "r1" ? (
					<ActionMenuItem>Edit {row.name}</ActionMenuItem>
				) : null,
			rowTitle: (row: Row) => row.name,
			fields: FIELDS,
		},
	});
	return (
		<>
			<button type="button" onClick={() => cursor.move("next")}>
				Next
			</button>
			<DataList
				table={table}
				{...(groups === null ? { label: "Everyone" } : { groups })}
				highlight={cursor}
				empty={<p>No rows</p>}
				rowLink={(row, props) => (
					<RowLink href={`/rows/${row.id}`} {...props} />
				)}
			/>
		</>
	);
}

function names(): string[] {
	return [
		...document.querySelectorAll<HTMLElement>(
			'[data-row-id] [data-slot="entity-list-row-primary"]',
		),
	].map((title) => title.textContent);
}

describe("DataList", () => {
	it("has no axe violations", async () => {
		const { container } = render(<Probe />);
		await expectNoAxeViolations(container);
	});

	it("keeps the order of the table without groups", () => {
		render(<Probe groups={null} />);

		const list = within(screen.getByRole("list", { name: "Everyone" }));
		expect(list.getAllByRole("listitem")).toHaveLength(4);
		expect(names()).toEqual(["Alice", "Bob", "Carol", "Dan"]);
	});

	it("shows each group with its name and its count, in the order of the groups", () => {
		render(<Probe />);

		expect(
			screen.getByRole("button", { name: "Team red 12" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Team blue" }),
		).toBeInTheDocument();
		expect(names()).toEqual(["Alice", "Carol", "Bob", "Dan"]);
		expect(
			within(screen.getByRole("list", { name: "Team red 12" })).getAllByRole(
				"listitem",
			),
		).toHaveLength(2);
	});

	it("links each row with the row link of the table", () => {
		render(<Probe />);

		const link = within(getRow("r1")).getByRole("link");
		expect(link).toHaveAttribute("href", "/rows/r1");
		expect(link).toHaveTextContent("Alice");
		expect(link).toHaveTextContent("red side");
	});

	it("hides the value of a column that the view settings hide", () => {
		render(<Probe columnVisibility={{ team: false }} />);

		expect(within(getRow("r1")).getByText("Alice")).toBeInTheDocument();
		expect(within(getRow("r1")).queryByText("red side")).toBeNull();
	});

	it("hides the field that the header of its group shows", () => {
		render(
			<Probe
				groups={(rows) =>
					byTeam(rows).map((group) =>
						group.id === "red"
							? Object.assign(group, { field: "team" })
							: group,
					)
				}
			/>,
		);

		expect(within(getRow("r1")).queryByText("red side")).toBeNull();
		expect(within(getRow("b1")).getByText("blue side")).toBeInTheDocument();
	});

	it("moves the highlight over the rows of open groups only", async () => {
		const user = userEvent.setup();
		render(<Probe />);
		await user.click(screen.getByRole("button", { name: "Team red 12" }));

		await user.click(screen.getByRole("button", { name: "Next" }));
		expect(getRow("b1")).toHaveAttribute("data-state", "highlighted");
		await user.click(screen.getByRole("button", { name: "Next" }));

		expect(getRow("b2")).toHaveAttribute("data-state", "highlighted");
		expect(within(getRow("b2")).getByRole("link")).toHaveFocus();
	});

	it("goes on after the highlighted row when its group closes", async () => {
		const user = userEvent.setup();
		const [alice, bob, carol, dan] = ROWS as [Row, Row, Row, Row];
		render(
			<Probe
				groups={() => [
					{ id: "first", title: "First", rows: [alice] },
					{ id: "second", title: "Second", rows: [bob] },
					{ id: "third", title: "Third", rows: [carol, dan] },
				]}
			/>,
		);
		await user.click(screen.getByRole("button", { name: "Next" }));
		await user.click(screen.getByRole("button", { name: "Next" }));
		expect(getRow("b1")).toHaveAttribute("data-state", "highlighted");

		await user.click(screen.getByRole("button", { name: "Second" }));
		await user.click(screen.getByRole("button", { name: "Next" }));

		expect(getRow("r2")).toHaveAttribute("data-state", "highlighted");
	});

	it("gives a menu trigger only to a row with actions", async () => {
		const user = userEvent.setup();
		render(<Probe />);

		expect(
			within(getRow("b1")).queryByRole("button", { name: "Open menu" }),
		).toBeNull();
		await user.click(
			within(getRow("r1")).getByRole("button", { name: "Open menu" }),
		);

		expect(
			await screen.findByRole("menuitem", { name: "Edit Alice" }),
		).toBeInTheDocument();
	});

	it("opens the context menu of the right-clicked row", async () => {
		render(<Probe />);

		fireEvent.contextMenu(within(getRow("r1")).getByText("Alice"));

		expect(
			await screen.findByRole("menuitem", { name: "Edit Alice" }),
		).toBeInTheDocument();
	});

	it.each([
		[
			"a row in no group",
			(rows: ReadonlyArray<Row>) => byTeam(rows).slice(0, 1),
			/"b1" is in no group/,
		],
		[
			"a row in two groups",
			(rows: ReadonlyArray<Row>) => [
				...byTeam(rows),
				{ id: "all", title: "All", rows },
			],
			/"r1" is in two groups/,
		],
		[
			"a group that names a field the list does not have",
			(rows: ReadonlyArray<Row>) =>
				byTeam(rows).map((group) => Object.assign(group, { field: "colour" })),
			/names the field "colour"/,
		],
	])("throws on %s", (_, groups, message) => {
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		onTestFinished(() => consoleError.mockRestore());

		expect(() => render(<Probe groups={groups} />)).toThrow(message);
	});

	it("shows the empty slot without rows", () => {
		render(<Probe data={[]} />);

		expect(screen.getByText("No rows")).toBeInTheDocument();
	});

	it("drops the selection when the last row leaves", async () => {
		const user = userEvent.setup();
		const store = createHighlightStore();
		const { rerender } = render(<Probe store={store} />);
		await user.click(screen.getByRole("checkbox", { name: "Select Alice" }));
		expect(store.getState().selection).not.toBeNull();

		rerender(<Probe store={store} data={[]} />);

		await waitFor(() => expect(store.getState().selection).toBeNull());
	});
});
