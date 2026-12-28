import { StatusDot } from "@geonosis/ui/components/status";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("<StatusDot>", () => {
	it("names the state when no text shows it", () => {
		render(<StatusDot tone="success" label="On track" />);

		expect(screen.getByRole("img", { name: "On track" })).toBeInTheDocument();
	});

	it("stays out of the accessibility tree next to a visible state", () => {
		render(
			<p>
				<StatusDot tone="success" decorative />9 days left
			</p>,
		);

		expect(screen.queryByRole("img")).not.toBeInTheDocument();
	});
});
