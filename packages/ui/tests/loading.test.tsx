import {
	DetailCardsSkeleton,
	TableRowsSkeleton,
} from "@geonosis/ui/patterns/loading";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("loading primitives", () => {
	describe("TableRowsSkeleton", () => {
		it("renders `rows` × `columns` skeleton bars", () => {
			const { container } = render(<TableRowsSkeleton rows={4} columns={3} />);
			const skeletons = container.querySelectorAll("[data-slot='skeleton']");
			expect(skeletons).toHaveLength(12);
		});
	});

	describe("DetailCardsSkeleton", () => {
		it("renders one skeleton per card entry", () => {
			const { container } = render(
				<DetailCardsSkeleton cards={["h-32", "h-48", "h-16", "h-24"]} />,
			);
			const skeletons = container.querySelectorAll("[data-slot='skeleton']");
			expect(skeletons).toHaveLength(4);
		});
	});
});
