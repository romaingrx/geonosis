import {
	EntityListRow,
	EntityListRows,
} from "@geonosis/ui/components/entity-list-row";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const ROW_HEIGHT = 48;
const LIST_BORDER = 1;
const SCROLL = '[data-slot="entity-list-rows-scroll"]';

// jsdom has no layout. Each row reports its place in a list of rows of one
// height under a top border, as a browser lays them out.
function layOutRows() {
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
		function (this: Element) {
			const index = this.parentElement
				? Array.prototype.indexOf.call(this.parentElement.children, this)
				: 0;
			const top = this.tagName === "LI" ? LIST_BORDER + index * ROW_HEIGHT : 0;
			return DOMRect.fromRect({ y: top, height: ROW_HEIGHT });
		},
	);
}

function renderRows(count: number) {
	render(
		<EntityListRows className="border-t" maxRows={6}>
			{Array.from({ length: count }, (_, index) => (
				<EntityListRow key={index}>{`Row ${index + 1}`}</EntityListRow>
			))}
		</EntityListRows>,
	);
	return screen.getByRole("list");
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("<EntityListRows maxRows>", () => {
	it("scrolls the rows past the cap and shows half of the next row", () => {
		layOutRows();
		const list = renderRows(8);

		const scroll = list.closest<HTMLElement>(SCROLL);
		expect(scroll).toHaveClass("scroll-fade-y", "overflow-y-auto");
		expect(scroll?.style.maxHeight).toBe(`${LIST_BORDER + 6.5 * ROW_HEIGHT}px`);
		expect(screen.getAllByRole("listitem")).toHaveLength(8);
	});

	it("shows a list at the cap in full, without a scroll region or a fade", () => {
		const list = renderRows(6);

		expect(list.closest(SCROLL)).toBeNull();
		expect(list.closest(".scroll-fade-y")).toBeNull();
		expect(screen.getAllByRole("listitem")).toHaveLength(6);
	});
});
