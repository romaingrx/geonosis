import {
	DetailGrid,
	DetailGridGroups,
	type EntityFieldSpec,
} from "@geonosis/ui/data-table";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

interface Row {
	issueRef: string | null;
	currency: string;
	remote: boolean;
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
	{
		id: "remote",
		label: "Remote review",
		detail: {
			onDemand: (row) => !row.remote,
			render: (row) => (row.remote ? "Yes" : "No"),
		},
	},
];

function terms() {
	return screen.queryAllByRole("term").map((term) => term.textContent);
}

describe("DetailGrid", () => {
	it("shows the default values after the others, only when the reader asks", async () => {
		const user = userEvent.setup();
		render(
			<DetailGrid
				title="Details"
				specs={SPECS}
				row={{ issueRef: "GEO-77812", currency: "EUR", remote: false }}
			/>,
		);

		expect(terms()).toEqual(["Issue reference"]);
		await user.click(
			screen.getByRole("button", { name: "Show 2 more fields" }),
		);
		expect(terms()).toEqual(["Issue reference", "Currency", "Remote review"]);
	});

	it("shows the default values at once when no other field shows", () => {
		render(
			<DetailGrid
				title="Details"
				specs={SPECS}
				row={{ issueRef: null, currency: "EUR", remote: false }}
			/>,
		);

		expect(terms()).toEqual(["Currency", "Remote review"]);
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("shows an on-demand field at once when its test says so", () => {
		render(
			<DetailGrid
				title="Details"
				specs={SPECS}
				row={{ issueRef: null, currency: "EUR", remote: true }}
			/>,
		);

		expect(terms()).toEqual(["Remote review"]);
		expect(screen.getByRole("definition")).toHaveTextContent("Yes");
		expect(
			screen.getByRole("button", { name: "Show 1 more field" }),
		).toBeInTheDocument();
	});

	it("shows no heading without a title", () => {
		render(
			<DetailGrid
				specs={SPECS}
				row={{ issueRef: "GEO-77812", currency: "EUR", remote: true }}
			/>,
		);

		expect(screen.queryByRole("heading")).toBeNull();
		expect(terms()).toEqual(["Issue reference", "Remote review"]);
	});
});

describe("DetailGridGroups", () => {
	const ROW = { issueRef: "GEO-77812", currency: "EUR", remote: true };
	const GROUPED: ReadonlyArray<EntityFieldSpec<Row>> = [
		{
			id: "issue_ref",
			label: "Issue reference",
			group: "Issue",
			detail: { render: (row) => row.issueRef },
		},
		{ id: "hidden", label: "Hidden", group: "Issue" },
		{
			id: "remote",
			label: "Remote review",
			group: "Review",
			detail: { render: () => "Yes" },
		},
	];

	it("shows one titled grid for each group, in the order of the specs", () => {
		render(<DetailGridGroups specs={GROUPED} row={ROW} />);

		expect(
			screen.getAllByRole("heading").map((heading) => heading.textContent),
		).toEqual(["Issue", "Review"]);
		expect(terms()).toEqual(["Issue reference", "Remote review"]);
	});

	it("throws when a detail field has no group", () => {
		expect(() => render(<DetailGridGroups specs={SPECS} row={ROW} />)).toThrow(
			'The detail field "currency" has no group.',
		);
	});
});

describe("DetailGridGroups folding", () => {
	const ROW = { issueRef: "GEO-77812", currency: "EUR", remote: true };
	const GROUPS: ReadonlyArray<EntityFieldSpec<Row>> = [
		{
			id: "issue_ref",
			label: "Issue reference",
			group: "Issue",
			detail: { summary: true, render: (row) => row.issueRef },
		},
		{
			id: "currency",
			label: "Currency",
			group: "Issue",
			detail: {
				summary: (row) => `Paid in ${row.currency}`,
				render: (row) => row.currency,
			},
		},
		{
			id: "remote",
			label: "Remote review",
			group: "Review",
			detail: { render: () => "Yes" },
		},
	];

	it("starts a group with a summary value closed, and keeps its rows in the page", async () => {
		const user = userEvent.setup();
		const { container } = render(<DetailGridGroups specs={GROUPS} row={ROW} />);

		const issue = screen.getByRole("button", { name: "Issue" });
		expect(
			container.querySelector('[hidden="until-found"] dt'),
		).toHaveTextContent("Issue reference");
		expect(issue).toHaveAttribute("aria-expanded", "false");
		expect(issue).toHaveTextContent("GEO-77812·Paid in EUR");
		expect(screen.getByRole("button", { name: "Review" })).toHaveAttribute(
			"aria-expanded",
			"true",
		);
		expect(terms()).toEqual(["Remote review"]);

		await user.click(issue);
		expect(issue).toHaveAttribute("aria-expanded", "true");
		expect(terms()).toEqual(["Issue reference", "Currency", "Remote review"]);
	});

	it("reads and reports its state by the id of the first field of the group", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn<(key: string, open: boolean) => void>();
		render(
			<DetailGridGroups
				specs={GROUPS}
				row={ROW}
				fold={(key) => ({
					open: key === "issue_ref" ? true : undefined,
					onOpenChange: (open) => {
						onOpenChange(key, open);
					},
				})}
			/>,
		);

		expect(terms()).toEqual(["Issue reference", "Currency", "Remote review"]);
		await user.click(screen.getByRole("button", { name: "Issue" }));
		expect(onOpenChange).toHaveBeenCalledWith("issue_ref", false);
	});
});

it("starts a group open when no summary field has a value", () => {
	render(
		<DetailGridGroups
			specs={[
				{
					id: "issue_ref",
					label: "Issue reference",
					group: "Issue",
					detail: {
						summary: true,
						condition: (row: Row) => row.issueRef !== null,
						render: (row: Row) => row.issueRef,
					},
				},
				{
					id: "currency",
					label: "Currency",
					group: "Issue",
					detail: { render: (row: Row) => row.currency },
				},
			]}
			row={{ issueRef: null, currency: "EUR", remote: true }}
		/>,
	);

	expect(screen.getByRole("button", { name: "Issue" })).toHaveAttribute(
		"aria-expanded",
		"true",
	);
	expect(terms()).toEqual(["Currency"]);
});
