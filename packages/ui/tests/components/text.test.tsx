import { Text } from "@geonosis/ui/components/text";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("<Text>", () => {
	it("renders a body paragraph", () => {
		render(<Text as="p">Body</Text>);
		const text = screen.getByText("Body");
		expect(text.tagName).toBe("P");
		expect(text).toHaveClass("text-sm");
	});

	it("renders the element of as and keeps its props", () => {
		render(
			<Text as="dd" id="key" size="caption" tone="muted">
				BE-1
			</Text>,
		);
		const text = screen.getByText("BE-1");
		expect(text.tagName).toBe("DD");
		expect(text).toHaveAttribute("id", "key");
		expect(text).toHaveClass("text-xs", "text-muted-foreground");
	});

	it("adds no size class when the size is inherited", () => {
		render(
			<Text as="p" size="inherit">
				Inline
			</Text>,
		);
		expect(screen.getByText("Inline").className).not.toMatch(/\btext-/);
	});

	it("keeps the title size beside a color class", () => {
		render(
			<Text as="p" size="title" tone="muted">
				Title
			</Text>,
		);
		expect(screen.getByText("Title")).toHaveClass(
			"text-title",
			"text-muted-foreground",
		);
	});
});
