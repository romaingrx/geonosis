import { IntValue } from "@geonosis/ui/value";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("IntValue", () => {
	it("renders the integer value", () => {
		const { container } = render(<IntValue value={42} />);
		expect(container).toHaveTextContent("42");
	});

	it("appends the unit when supplied", () => {
		const { container } = render(<IntValue value={5} unit="kilometer" />);
		expect(container).toHaveTextContent("5 km");
	});

	it("groups the digits unless grouping is off", () => {
		const { container, rerender } = render(<IntValue value={12_345} />);
		expect(container).toHaveTextContent("12,345");
		rerender(<IntValue value={2019} grouping={false} />);
		expect(container).toHaveTextContent("2019");
	});

	it("falls back to <NoValue /> when value is null or undefined", () => {
		const { container, rerender } = render(<IntValue value={null} />);
		expect(container.querySelector("span")?.textContent).toBe("—");
		rerender(<IntValue value={undefined} />);
		expect(container.querySelector("span")?.textContent).toBe("—");
	});
});
