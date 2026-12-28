import {
	FilterReadout,
	type FilterReadoutItem,
} from "@geonosis/ui/data-table/filters";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

function buildItems(count: number): FilterReadoutItem[] {
	return Array.from({ length: count }, (_, i) => ({
		key: `f${i}`,
		label: `Field ${i}`,
		value: `is value ${i}`,
	}));
}

describe("FilterReadout", () => {
	it("renders a label and value segment per item", () => {
		render(<FilterReadout items={buildItems(2)} />);

		expect(screen.getByText("Field 0")).toBeInTheDocument();
		expect(screen.getByText("is value 0")).toBeInTheDocument();
		expect(screen.getByText("Field 1")).toBeInTheDocument();
		expect(screen.getByText("is value 1")).toBeInTheDocument();
		expect(
			document.querySelectorAll('[data-slot="filter-readout-item"]'),
		).toHaveLength(2);
	});

	it("truncates at the default max of 4 with a +N more chip", () => {
		render(<FilterReadout items={buildItems(6)} />);

		expect(
			document.querySelectorAll('[data-slot="filter-readout-item"]'),
		).toHaveLength(4);
		expect(screen.queryByText("Field 4")).not.toBeInTheDocument();
		expect(screen.getByText("+2 more")).toBeInTheDocument();
	});

	it("respects a custom max", () => {
		render(<FilterReadout items={buildItems(3)} max={1} />);

		expect(
			document.querySelectorAll('[data-slot="filter-readout-item"]'),
		).toHaveLength(1);
		expect(screen.getByText("+2 more")).toBeInTheDocument();
	});

	it("shows no +N chip when everything fits", () => {
		render(<FilterReadout items={buildItems(4)} />);

		expect(screen.queryByText(/more$/)).not.toBeInTheDocument();
	});

	it("renders nothing for an empty item list", () => {
		render(<FilterReadout items={[]} />);

		expect(
			document.querySelector('[data-slot="filter-readout"]'),
		).not.toBeInTheDocument();
	});
});
