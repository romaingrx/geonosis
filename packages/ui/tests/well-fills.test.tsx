import { Combobox, ComboboxChip, ComboboxChips } from "@geonosis/ui/combobox";
import { InputGroupButton } from "@geonosis/ui/input-group";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

// In the dark theme, `tests/styles/tokens.test.ts` keeps `track` visible on a
// well. `muted` and `accent` are not.
describe("the fills on the well of a dark field", () => {
	it("paints a combobox chip with the track", () => {
		render(
			<Combobox multiple defaultValue={["Ada"]}>
				<ComboboxChips>
					<ComboboxChip removeLabel="Remove Ada">Ada</ComboboxChip>
				</ComboboxChips>
			</Combobox>,
		);

		expect(screen.getByText("Ada")).toHaveClass("bg-track");
	});

	it("paints the hover of a ghost button with the track", () => {
		render(<InputGroupButton>Clear</InputGroupButton>);

		const button = screen.getByRole("button", { name: "Clear" });
		expect(button).toHaveClass("dark:hover:bg-track");
		expect(button).not.toHaveClass("dark:hover:bg-accent/50");
	});

	it("keeps the hover of a button with a fill", () => {
		render(<InputGroupButton variant="default">Send</InputGroupButton>);

		expect(screen.getByRole("button", { name: "Send" })).not.toHaveClass(
			"dark:hover:bg-track",
		);
	});
});
