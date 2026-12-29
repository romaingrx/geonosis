import { SelectableRow } from "@geonosis/ui/components/selectable-list";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

describe("SelectableRow", () => {
	it("toggles the disclosure", async () => {
		const user = userEvent.setup();
		const onExpandedChange = vi.fn();
		render(
			<SelectableRow
				title="Advanced properties"
				expanded={false}
				onExpandedChange={onExpandedChange}
				detailToggleLabel="Show details"
				detail={<p>Rank — position in the sorted view.</p>}
			/>,
		);
		await user.click(screen.getByRole("button", { name: "Show details" }));
		expect(onExpandedChange).toHaveBeenCalledWith(true);
	});

	it("shows the detail content when expanded", () => {
		render(
			<SelectableRow
				title="Advanced properties"
				expanded
				detailToggleLabel="Show details"
				detail={<p>Rank — position in the sorted view.</p>}
			/>,
		);
		expect(
			screen.getByText("Rank — position in the sorted view."),
		).toBeInTheDocument();
	});

	it("surfaces a string label as a `title` tooltip so cropped text is recoverable", () => {
		const description = "The rank of an issue among the issues that wait.";
		const { rerender } = render(
			<SelectableRow title="Rank of the issue" description={description} />,
		);
		expect(screen.getByText("Rank of the issue")).toHaveAttribute(
			"title",
			"Rank of the issue",
		);
		expect(screen.getByText(description)).toHaveAttribute("title", description);

		// A composed node has no single string to surface — no tooltip.
		rerender(
			<SelectableRow
				title={<span data-testid="node-title">Rank of the issue</span>}
			/>,
		);
		expect(screen.getByTestId("node-title").parentElement).not.toHaveAttribute(
			"title",
		);
	});

	it("does not accept a disclosure without a name", () => {
		// @ts-expect-error -- the toggle would be a button without a name.
		const nameless = <SelectableRow title="Rank" detail={<p>Details</p>} />;

		expect(nameless.props).not.toHaveProperty("detailToggleLabel");
	});
});
