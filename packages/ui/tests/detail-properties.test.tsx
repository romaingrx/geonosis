import {
	DetailProperties,
	type EntityFieldSpec,
} from "@geonosis/ui/data-table";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderWithTooltip } from "./fixtures/render";

interface Row {
	issueRef: string | null;
	currency: string;
}

const SPECS: ReadonlyArray<EntityFieldSpec<Row>> = [
	{
		id: "currency",
		label: "Currency",
		detail: { onDemand: true, render: (row) => row.currency },
	},
	{
		id: "issue_ref",
		label: "Issue reference",
		detail: {
			condition: (row) => row.issueRef !== null,
			render: (row) => row.issueRef,
		},
	},
];

function terms() {
	return screen.queryAllByRole("term").map((term) => term.textContent);
}

describe("DetailProperties", () => {
	it("shows the default values after the others, only when the reader asks", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<DetailProperties
				title="Mission"
				specs={SPECS}
				row={{ issueRef: "GEO-77812", currency: "EUR" }}
			/>,
		);

		expect(terms()).toEqual(["Issue reference"]);
		await user.click(screen.getByRole("button", { name: "Show 1 more field" }));
		expect(terms()).toEqual(["Issue reference", "Currency"]);
	});

	it("keeps the default values hidden when no other field shows", () => {
		renderWithTooltip(
			<DetailProperties
				title="Mission"
				specs={SPECS}
				row={{ issueRef: null, currency: "EUR" }}
			/>,
		);

		expect(screen.getByText("Mission")).toBeInTheDocument();
		expect(terms()).toEqual([]);
		expect(
			screen.getByRole("button", { name: "Show 1 more field" }),
		).toBeInTheDocument();
	});

	it("shows a block field under its label, out of the property rows", () => {
		renderWithTooltip(
			<DetailProperties
				title="Mission"
				specs={[
					...SPECS,
					{
						id: "description",
						label: "Issue description",
						detail: { layout: "block", render: () => "Check the rear axle." },
					},
				]}
				row={{ issueRef: "GEO-77812", currency: "EUR" }}
			/>,
		);

		expect(terms()).toEqual(["Issue reference", "Issue description"]);
		expect(
			screen.getAllByRole("definition").map((value) => value.textContent),
		).toContain("Check the rear axle.");
	});
});
