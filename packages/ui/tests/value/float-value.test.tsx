import { DEFAULT_FLOAT_DECIMALS } from "@geonosis/ui/constants";
import { FloatValue } from "@geonosis/ui/value";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("FloatValue", () => {
	it("renders the formatted value with the centralized default decimals", () => {
		const { container } = render(<FloatValue value={0.946612} />);
		expect(container).toHaveTextContent(
			(0.946612).toFixed(DEFAULT_FLOAT_DECIMALS),
		);
	});

	it("respects a per-call decimals override", () => {
		const { container } = render(<FloatValue value={1.2345} decimals={2} />);
		expect(container).toHaveTextContent("1.23");
	});

	it("appends the unit suffix", () => {
		const { container } = render(
			<FloatValue value={-7.81} decimals={2} unit="millimeter" />,
		);
		expect(container).toHaveTextContent("-7.81 mm");
	});

	it("falls back to <NoValue /> when value is null or undefined", () => {
		const { container, rerender } = render(<FloatValue value={null} />);
		expect(container.querySelector("span")?.textContent).toBe("—");
		rerender(<FloatValue value={undefined} />);
		expect(container.querySelector("span")?.textContent).toBe("—");
	});

	it("applies tabular-nums for column-aligned digits in dense tables", () => {
		const { container } = render(<FloatValue value={1} />);
		expect(container.querySelector("span")?.className).toContain(
			"tabular-nums",
		);
	});
});
