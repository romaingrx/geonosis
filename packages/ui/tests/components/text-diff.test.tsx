import { TextDiff } from "@geonosis/ui/components/text-diff";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

const texts = (role: string) =>
	screen.queryAllByRole(role).map(({ textContent }) => textContent);

describe("TextDiff", () => {
	it("marks the words that were added and removed, and keeps the others", () => {
		const { container } = render(
			<TextDiff before="It folds all sums" after="It folds most sums fast" />,
		);
		expect(texts("deletion")).toEqual(["all"]);
		expect(texts("insertion")).toEqual(["most", " fast"]);
		expect(container).toHaveTextContent("It folds allmost sums fast");
	});

	it("marks a change of the Markdown and of the line breaks", () => {
		render(<TextDiff before="a b" after={"a\n**b**"} />);
		expect(texts("insertion").join("")).toContain("**");
	});

	it("marks nothing in equal texts", () => {
		const { container } = render(<TextDiff before="same" after="same" />);
		expect(texts("insertion")).toEqual([]);
		expect(texts("deletion")).toEqual([]);
		expect(container).toHaveTextContent("same");
	});

	it("shows an emptied text as removed", () => {
		render(<TextDiff before="gone" after="" />);
		expect(texts("deletion")).toEqual(["gone"]);
	});
});
