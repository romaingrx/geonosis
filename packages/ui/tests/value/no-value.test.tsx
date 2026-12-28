import { NoValue } from "@geonosis/ui/value";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("NoValue", () => {
	it("renders an em-dash inside a span", () => {
		const { container } = render(<NoValue />);
		const span = container.querySelector("span");
		expect(span).not.toBeNull();
		expect(span).toHaveTextContent("—");
	});

	it("hides the glyph from assistive tech via aria-hidden", () => {
		// The "no value" semantic is conveyed by the surrounding context
		// (a cell that's empty, a label without a value pill). We don't
		// want a screen reader to announce the dash itself.
		const { container } = render(<NoValue />);
		expect(container.querySelector("span")).toHaveAttribute(
			"aria-hidden",
			"true",
		);
	});

	it("merges callers' className with the default muted styling", () => {
		const { container } = render(<NoValue className="opacity-50" />);
		const span = container.querySelector("span");
		expect(span?.className).toContain("text-muted-foreground");
		expect(span?.className).toContain("opacity-50");
	});
});
