import { MoneyValue } from "@geonosis/ui/value";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("MoneyValue", () => {
	it("formats a decimal string in its currency", () => {
		const { container } = render(
			<MoneyValue value="12500.00" currency="EUR" />,
		);
		expect(container.textContent).toMatch(/12[,.  ]?500[.,]00/);
		expect(container.textContent).toContain("€");
	});

	it("falls back to <NoValue /> for null", () => {
		const { container } = render(<MoneyValue value={null} currency="EUR" />);
		expect(container.querySelector("span")?.textContent).toBe("—");
	});
});
