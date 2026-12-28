import {
	DetailSectionList,
	type EntityFieldSpec,
} from "@geonosis/ui/data-table";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

interface Row {
	estimated: boolean;
	points: number | null;
	key: string;
}

const SPECS: ReadonlyArray<EntityFieldSpec<Row>> = [
	{
		id: "points",
		label: "Points",
		detail: {
			condition: (row) => row.points !== null,
			render: (row) => <span>{row.points} points</span>,
			edit: () => <input aria-label="Points" />,
		},
	},
	{
		id: "key",
		label: "Key",
		detail: { render: (row) => <span>{row.key}</span> },
	},
	{
		id: "hours",
		label: "Hours",
		detail: {
			render: () => <span>8 h</span>,
			edit: () => <input aria-label="Hours" />,
			editCondition: (row) => row.estimated,
		},
	},
];

const ROW: Row = { estimated: false, points: null, key: "GEO-123" };

describe("DetailSectionList", () => {
	it("hides an empty field in read mode", () => {
		render(<DetailSectionList specs={SPECS} row={ROW} />);

		expect(screen.queryByText("Points")).not.toBeInTheDocument();
		expect(screen.getByText("GEO-123")).toBeInTheDocument();
	});

	it("shows the editor of an empty field in edit mode and keeps read-only fields", () => {
		render(<DetailSectionList specs={SPECS} row={ROW} editing />);

		expect(screen.getByRole("textbox", { name: "Points" })).toBeInTheDocument();
		expect(screen.getByText("GEO-123")).toBeInTheDocument();
	});

	it("shows an editor only when its edit condition holds", () => {
		const { rerender } = render(
			<DetailSectionList specs={SPECS} row={ROW} editing />,
		);
		expect(
			screen.queryByRole("textbox", { name: "Hours" }),
		).not.toBeInTheDocument();

		rerender(
			<DetailSectionList
				specs={SPECS}
				row={{ ...ROW, estimated: true }}
				editing
			/>,
		);
		expect(screen.getByRole("textbox", { name: "Hours" })).toBeInTheDocument();
	});
});
