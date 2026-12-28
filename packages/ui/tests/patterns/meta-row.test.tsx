import { MetaRow } from "@geonosis/ui/patterns/meta-row";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("MetaRow", () => {
	it("shows the visible items in order, with a hidden dot between two", () => {
		const { container } = render(
			<MetaRow>
				{"OPR260042BRU"}
				{null}
				{"Brussels"}
			</MetaRow>,
		);

		expect(container).toHaveTextContent("OPR260042BRU·Brussels");
		const dots = container.querySelectorAll('[aria-hidden="true"]');
		expect(dots).toHaveLength(1);
	});

	it("renders nothing without a visible item", () => {
		const { container } = render(
			<MetaRow>
				{null}
				{false}
			</MetaRow>,
		);

		expect(container).toBeEmptyDOMElement();
	});
});
