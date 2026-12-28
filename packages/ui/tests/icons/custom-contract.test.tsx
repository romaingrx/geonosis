import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import * as customIcons from "../../src/icons/custom";

type CustomIcon = (typeof customIcons)[keyof typeof customIcons];

const customIconEntries: ReadonlyArray<[string, CustomIcon]> =
	Object.entries(customIcons);

function renderToSvg(Icon: CustomIcon): SVGSVGElement {
	const { container } = render(<Icon />);
	const svg = container.querySelector("svg");
	if (!svg) throw new Error("custom icon did not render an <svg> root");
	return svg;
}

/**
 * Gate for every glyph in `src/icons/custom`: each must be authored
 * via `createLucideIcon` and therefore carry the exact rendering
 * shell of a stock Lucide icon. Looping over the module's exports
 * means future customs are covered the moment they're exported.
 */
describe("custom icon contract", () => {
	it("covers every export of src/icons/custom", () => {
		expect(customIconEntries.length).toBeGreaterThan(0);
	});

	it.each(customIconEntries)("%s renders the Lucide shell", (_name, Icon) => {
		const svg = renderToSvg(Icon);
		expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
		expect(svg).toHaveAttribute("fill", "none");
		expect(svg).toHaveAttribute("stroke", "currentColor");
		expect(svg).toHaveAttribute("stroke-width", "2");
		expect(svg).toHaveAttribute("stroke-linecap", "round");
		expect(svg).toHaveAttribute("stroke-linejoin", "round");
		expect(svg).toHaveAttribute("width", "24");
		expect(svg).toHaveAttribute("height", "24");
		expect(svg.getAttribute("class")).toContain("lucide");
	});

	it.each(customIconEntries)(
		"%s children are geometry-only (no fills)",
		(_name, Icon) => {
			const svg = renderToSvg(Icon);
			const children = svg.querySelectorAll("*");
			expect(children.length).toBeGreaterThan(0);
			for (const child of children) {
				const fill = child.getAttribute("fill");
				expect(
					fill === null || fill === "none" || fill === "inherit",
					`<${child.tagName}> carries fill="${String(fill)}" — custom glyphs are stroke geometry only`,
				).toBe(true);
			}
		},
	);
});
