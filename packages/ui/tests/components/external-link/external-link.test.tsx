import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ExternalLink } from "../../../src/components/external-link";

it("says that it opens a new tab, which cannot reach this page", () => {
	render(<ExternalLink href="https://example.com/a">Example</ExternalLink>);
	const link = screen.getByRole("link", {
		name: /^Example\s*\(opens a new tab\)$/,
	});
	expect(link).toHaveAttribute("href", "https://example.com/a");
	expect(link).toHaveAttribute("target", "_blank");
	expect(link).toHaveAttribute("rel", "noopener noreferrer");
});
