import { WholeNumberInput } from "@geonosis/ui/components/number-input";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

describe("<WholeNumberInput>", () => {
	it("gives the typed number, and NaN for a blank", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(
			<WholeNumberInput aria-label="Days" value={3} onChange={onChange} />,
		);
		const input = screen.getByRole("textbox", { name: "Days" });
		expect(input).toHaveValue("3");

		await user.clear(input);
		expect(onChange).toHaveBeenLastCalledWith(Number.NaN);

		await user.type(input, "-7");
		expect(input).toHaveValue("-7");
		expect(onChange).toHaveBeenLastCalledWith(-7);
	});
});
