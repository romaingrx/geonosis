import { SaveStatus } from "@geonosis/ui/components/save-status";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

describe("<SaveStatus>", () => {
	it("keeps its live region when a save fails with a reason", async () => {
		const user = userEvent.setup();
		const { rerender } = render(<SaveStatus status="saving" />);
		const region = screen.getByRole("status");

		rerender(<SaveStatus status="failed" reason="The server is offline." />);

		expect(screen.getByRole("status")).toBe(region);
		expect(region).toHaveTextContent("Not saved");
		await user.click(screen.getByRole("button", { name: "Not saved" }));
		expect(
			await screen.findByText("The server is offline."),
		).toBeInTheDocument();
	});
});
