import { StatusGlyph } from "@geonosis/ui/components/status";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("<StatusGlyph>", () => {
	it("names the status when no text shows it", () => {
		render(<StatusGlyph stage="active" label="Active" />);

		expect(screen.getByRole("img", { name: "Active" })).toBeInTheDocument();
	});

	it("stays out of the accessibility tree next to a visible status name", () => {
		render(
			<button type="button">
				<StatusGlyph stage="active" decorative />
				Active
			</button>,
		);

		expect(screen.queryByRole("img")).not.toBeInTheDocument();
		expect(screen.getByRole("button")).toHaveAccessibleName("Active");
	});
});
