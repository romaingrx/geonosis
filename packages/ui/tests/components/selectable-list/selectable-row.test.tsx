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
				detailToggleLabel="Show metrics"
				detail={<p>Rank — position in the sorted view.</p>}
			/>,
		);
		await user.click(screen.getByRole("button", { name: "Show metrics" }));
		expect(onExpandedChange).toHaveBeenCalledWith(true);
	});

	it("shows the detail content when expanded", () => {
		render(
			<SelectableRow
				title="Advanced properties"
				expanded
				detailToggleLabel="Show metrics"
				detail={<p>Rank — position in the sorted view.</p>}
			/>,
		);
		expect(
			screen.getByText("Rank — position in the sorted view."),
		).toBeInTheDocument();
	});

	it("surfaces a string label as a `title` tooltip so cropped text is recoverable", () => {
		const description =
			"Composite score computed from the run's aggregated metrics.";
		const { rerender } = render(
			<SelectableRow title="Composite score" description={description} />,
		);
		expect(screen.getByText("Composite score")).toHaveAttribute(
			"title",
			"Composite score",
		);
		expect(screen.getByText(description)).toHaveAttribute("title", description);

		// A composed node has no single string to surface — no tooltip.
		rerender(
			<SelectableRow
				title={<span data-testid="node-title">Composite score</span>}
			/>,
		);
		expect(screen.getByTestId("node-title").parentElement).not.toHaveAttribute(
			"title",
		);
	});
});
