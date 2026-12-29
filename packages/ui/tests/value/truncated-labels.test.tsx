import { TruncatedLabels } from "@geonosis/ui/value";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("TruncatedLabels", () => {
	it("renders all items inline when they fit under the cap", () => {
		const { container } = render(
			<TruncatedLabels items={["Done", "Failed"]} max={2} />,
		);
		expect(container.textContent).toBe("Done, Failed");
	});

	it("appends a `+N more` overflow suffix once the cap is exceeded", () => {
		const { container } = render(
			<TruncatedLabels
				items={["Done", "Failed", "Pending", "Running"]}
				max={2}
			/>,
		);
		expect(container.textContent).toBe("Done, Failed +2 more");
	});

	it("falls back to <NoValue /> when items is empty", () => {
		const { container } = render(<TruncatedLabels items={[]} />);
		// `<NoValue />` is the default fallback — its em-dash + aria-hidden
		// span identifies it without coupling the test to the import.
		const span = container.querySelector('[aria-hidden="true"]');
		expect(span).not.toBeNull();
		expect(span).toHaveTextContent("—");
	});

	it("honors a caller-provided emptyFallback (including null)", () => {
		const { container, rerender } = render(
			<TruncatedLabels items={[]} emptyFallback={<span>none yet</span>} />,
		);
		expect(screen.getByText("none yet")).toBeInTheDocument();
		rerender(<TruncatedLabels items={[]} emptyFallback={null} />);
		expect(container.textContent).toBe("");
	});

	it("defaults `max` to 2 to match the pill / chip context", () => {
		const { container } = render(<TruncatedLabels items={["a", "b", "c"]} />);
		expect(container.textContent).toBe("a, b +1 more");
	});
});
