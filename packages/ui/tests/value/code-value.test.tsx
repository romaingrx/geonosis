import { CodeValue } from "@geonosis/ui/value";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("CodeValue", () => {
	it("renders a semantic <code> element with the shared identifier type", () => {
		const { container } = render(<CodeValue value="RUN-1234" />);
		const el = container.querySelector("code");
		expect(el).toHaveTextContent("RUN-1234");
		expect(el).toHaveClass("font-mono", "text-xs", "tracking-wider");
	});

	it("leaves emphasis to the caller so identity and metadata can differ", () => {
		const { container } = render(
			<CodeValue value="BE0123456789" className="text-muted-foreground" />,
		);
		expect(container.querySelector("code")).toHaveClass(
			"text-muted-foreground",
		);
	});

	it("falls back to <NoValue /> for an empty, null, or undefined identifier", () => {
		const { container, rerender } = render(<CodeValue value="" />);
		expect(container).toHaveTextContent("—");
		expect(container.querySelector("code")).toBeNull();
		rerender(<CodeValue value={null} />);
		expect(container).toHaveTextContent("—");
		rerender(<CodeValue value={undefined} />);
		expect(container).toHaveTextContent("—");
	});

	it("forwards className to the fallback", () => {
		render(<CodeValue value={null} className="dimmed-marker" />);
		expect(screen.getByText("—")).toHaveClass("dimmed-marker");
	});
});
