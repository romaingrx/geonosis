import { SkipLink } from "@geonosis/ui/components/skip-link";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

describe("<SkipLink>", () => {
	it("moves the focus to the main content and keeps the URL", async () => {
		const user = userEvent.setup();
		render(
			<>
				<SkipLink targetId="content" />
				<button type="button">Navigation</button>
				<div id="content" tabIndex={-1}>
					Content
				</div>
			</>,
		);
		const href = window.location.href;

		await user.tab();
		const link = screen.getByRole("link", { name: "Skip to content" });
		expect(link).toHaveFocus();

		await user.keyboard("{Enter}");
		expect(screen.getByText("Content")).toHaveFocus();
		expect(window.location.href).toBe(href);
	});
});
