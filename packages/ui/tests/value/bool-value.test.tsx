import { BoolValue } from "@geonosis/ui/value";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("BoolValue", () => {
	it("renders ✓ for true", () => {
		const { container } = render(<BoolValue value={true} />);
		expect(container).toHaveTextContent("✓");
	});

	it("renders − for false (a hyphen-minus visually aligned with NoValue)", () => {
		const { container } = render(<BoolValue value={false} />);
		expect(container).toHaveTextContent("−");
	});

	it("falls back to <NoValue /> for null and undefined", () => {
		const { container, rerender } = render(<BoolValue value={null} />);
		expect(container.querySelector("span")?.textContent).toBe("—");
		rerender(<BoolValue value={undefined} />);
		expect(container.querySelector("span")?.textContent).toBe("—");
	});
});
