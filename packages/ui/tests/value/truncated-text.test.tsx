import { TruncatedText } from "@geonosis/ui/value";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("TruncatedText", () => {
	it("clamps with `truncate` and exposes the full string via `title`", () => {
		const text =
			"Vina affinity score after minimisation (more negative = better)";
		render(<TruncatedText text={text} />);
		const el = screen.getByText(text);
		expect(el).toHaveClass("truncate");
		expect(el).toHaveAttribute("title", text);
	});

	it("falls back to <NoValue/> (no title) when the text is absent", () => {
		const { container } = render(<TruncatedText text={undefined} />);
		expect(screen.getByText("—")).toBeInTheDocument();
		expect(container.querySelector("[title]")).toBeNull();
	});

	it("forwards className to the fallback", () => {
		render(<TruncatedText text="" className="dimmed-marker" />);
		expect(screen.getByText("—")).toHaveClass("dimmed-marker");
	});
});
