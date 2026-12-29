import { useTable } from "@tanstack/react-table";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ActionMenuItem } from "../src/components/action-menu";
import { DataTable } from "../src/data-table/core/data-table";
import {
	buildColumns,
	type EntityFieldSpec,
} from "../src/data-table/core/field-spec";
import { rowActionsColumn } from "../src/data-table/core/row-actions-column";
import { dataTableFeatures } from "../src/data-table/core/table-features";
import { setupViewport } from "../src/testing/viewport";

interface Person {
	id: string;
	name: string;
	city: string | null;
	code: string;
	team: string;
}

const FIELDS: ReadonlyArray<EntityFieldSpec<Person, string>> = [
	{
		id: "name",
		label: "Name",
		table: { cell: (p) => p.name },
		list: { place: "title", render: (p) => p.name },
	},
	{
		id: "code",
		label: "Code",
		table: { cell: (p) => p.code },
		list: { place: "id", render: (p) => p.code },
	},
	{
		id: "city",
		label: "City",
		table: { cell: (p) => p.city },
		list: { place: "meta", render: (p) => p.city },
	},
	{
		id: "team",
		label: "Team",
		table: { cell: (p) => p.team },
		list: { place: "detail", render: (p) => p.team },
	},
];

const ROWS: Person[] = [
	{ id: "p1", name: "Anne Martin", city: "Namur", code: "P-1", team: "Red" },
	{ id: "p2", name: "Luc Dubois", city: null, code: "P-2", team: "Blue" },
];

const { columns: COLUMNS } = buildColumns({
	specs: FIELDS,
});

function PhoneProbe() {
	const table = useTable<typeof dataTableFeatures, Person>({
		features: dataTableFeatures,
		data: ROWS,
		columns: [...COLUMNS, rowActionsColumn<Person>()],
		getRowId: (p) => p.id,
		meta: {
			fields: FIELDS,
			rowActions: (p) => <ActionMenuItem>Edit {p.name}</ActionMenuItem>,
			rowButton: (p) => <button type="button">Call {p.name}</button>,
			rowTitle: (p) => p.name,
		},
	});
	return (
		<DataTable
			table={table}
			rowLink={(p, { children, ...props }) => (
				<a href={`/people/${p.id}`} {...props}>
					{children}
				</a>
			)}
		/>
	);
}

function phoneRow(name: string): HTMLElement {
	const item = screen.getByText(name).closest("li");
	if (item === null) throw new Error(`No phone row for ${name}.`);
	return item;
}

function facts(name: string): Element | null {
	return phoneRow(name).querySelector('[data-slot="phone-row-facts"]');
}

describe("DataTable on a phone", () => {
	setupViewport({ initial: "mobile" });

	it("shows two-line rows instead of a table", () => {
		render(<PhoneProbe />);

		expect(screen.queryByRole("table")).toBeNull();
		expect(within(phoneRow("Anne Martin")).getByRole("link")).toHaveAttribute(
			"href",
			"/people/p1",
		);
		expect(facts("Anne Martin")).toHaveTextContent("P-1·Namur");
	});

	it("shows the detail on its own line, before the facts", () => {
		render(<PhoneProbe />);

		expect(facts("Anne Martin")?.previousSibling).toHaveTextContent(/^Red$/);
	});

	it("leaves an empty fact out", () => {
		render(<PhoneProbe />);

		expect(facts("Luc Dubois")).toHaveTextContent(/^P-2$/);
	});

	it("shows the main action of the row beside its menu", () => {
		render(<PhoneProbe />);

		expect(
			within(phoneRow("Luc Dubois")).getByRole("button", {
				name: "Call Luc Dubois",
			}),
		).toBeInTheDocument();
	});

	it("opens the row menu from a trigger on the row", async () => {
		const user = userEvent.setup();
		render(<PhoneProbe />);

		await user.click(
			within(phoneRow("Anne Martin")).getByRole("button", {
				name: "Open menu",
			}),
		);

		expect(await screen.findByText("Edit Anne Martin")).toBeInTheDocument();
	});
});

describe("buildColumns", () => {
	it("throws on a list with no title field, on every screen", () => {
		expect(() =>
			buildColumns({
				specs: FIELDS.filter((field) => field.list?.place !== "title"),
			}),
		).toThrow("A list needs a field with a `list` title slot.");
	});
});
