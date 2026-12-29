import { EntityListView } from "@geonosis/ui/patterns/entity-list-layout";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

function renderList({ isEmpty }: { isEmpty: boolean }) {
	return render(
		<EntityListView
			title="Issues"
			body={<p>rows</p>}
			viewTabs={<button type="button">All issues</button>}
			toolbar={<input aria-label="Search" />}
			viewControls={<button type="button">Filter</button>}
			actions={<button type="button">New issue</button>}
			isEmpty={isEmpty}
			empty={<button type="button">New issue</button>}
		/>,
	);
}

describe("EntityListView", () => {
	it("puts the views, the search, the controls, and the action in one row", () => {
		const { container } = renderList({ isEmpty: false });
		const row = container.querySelector<HTMLElement>(
			'[data-slot="entity-list-control-row"]',
		);
		if (row === null) throw new Error("The list has no control row.");
		const names = [...row.querySelectorAll("button, input")].map(
			(element) => element.getAttribute("aria-label") ?? element.textContent,
		);
		expect(names).toEqual(["All issues", "Search", "Filter", "New issue"]);
	});

	it("shows the action only in the empty state of an empty list", () => {
		renderList({ isEmpty: true });
		expect(screen.getAllByRole("button", { name: "New issue" })).toHaveLength(
			1,
		);
		expect(
			screen.queryByRole("button", { name: "Filter" }),
		).not.toBeInTheDocument();
	});
});
