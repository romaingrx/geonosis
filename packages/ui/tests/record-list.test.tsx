import { RecordList } from "@geonosis/ui/patterns/record-list";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("RecordList", () => {
	it("offers the add action when the list is empty", () => {
		render(
			<RecordList
				shown={0}
				total={0}
				emptyText="No label on this issue."
				addAction={<button type="button">Add party</button>}
			>
				{null}
			</RecordList>,
		);

		expect(screen.getByText("No label on this issue.")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Add party" }),
		).toBeInTheDocument();
	});

	it("offers the add action as the last line of the list", () => {
		render(
			<RecordList
				shown={1}
				total={1}
				emptyText="No label on this issue."
				addAction={<button type="button">Add party</button>}
			>
				<p>Marie Dupont</p>
			</RecordList>,
		);

		expect(
			screen.getByRole("button", { name: "Add party" }),
		).toBeInTheDocument();
	});

	it("notes the records that the page does not hold", () => {
		render(
			<RecordList shown={1} total={140} emptyText="No label on this issue.">
				<p>Marie Dupont</p>
			</RecordList>,
		);

		expect(screen.getByText("Showing 1 of 140.")).toBeInTheDocument();
	});
});
