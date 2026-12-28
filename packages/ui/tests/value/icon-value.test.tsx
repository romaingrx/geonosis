import { IconValue } from "@geonosis/ui/value";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

function StubIcon({ className }: { className?: string }) {
	return <svg data-testid="stub-icon" className={className} />;
}

describe("IconValue", () => {
	it("renders the icon beside the emphasized, clamped value", () => {
		render(<IconValue icon={StubIcon} text="Marie Dupont" />);
		const text = screen.getByText("Marie Dupont");
		expect(text).toHaveClass("truncate", "font-medium");
		expect(text).toHaveAttribute("title", "Marie Dupont");
		expect(screen.getByTestId("stub-icon")).toHaveClass("size-4", "shrink-0");
	});

	it("keeps the icon visible when the value is missing", () => {
		const { container, rerender } = render(
			<IconValue icon={StubIcon} text="" />,
		);
		expect(screen.getByTestId("stub-icon")).toBeInTheDocument();
		expect(container).toHaveTextContent("—");
		rerender(<IconValue icon={StubIcon} text={null} />);
		expect(screen.getByTestId("stub-icon")).toBeInTheDocument();
		expect(container).toHaveTextContent("—");
	});

	it("lets the row shrink so the ellipsis engages", () => {
		const { container } = render(<IconValue icon={StubIcon} text="Long" />);
		expect(container.querySelector('[data-slot="icon-value"]')).toHaveClass(
			"flex",
			"min-w-0",
		);
	});
});
