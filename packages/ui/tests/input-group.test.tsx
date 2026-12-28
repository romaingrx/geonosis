import {
	InputGroup,
	InputGroupAddon,
	InputGroupButton,
	InputGroupInput,
} from "@geonosis/ui/ui/input-group";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it } from "vitest";

describe("InputGroup", () => {
	it("gives a press on an addon to the input, and keeps the ref of the caller", async () => {
		const user = userEvent.setup();
		const ref = createRef<HTMLInputElement>();
		render(
			<InputGroup>
				<InputGroupAddon>kg</InputGroupAddon>
				<InputGroupInput ref={ref} aria-label="Weight" />
			</InputGroup>,
		);

		await user.click(screen.getByText("kg"));

		expect(screen.getByLabelText("Weight")).toHaveFocus();
		expect(ref.current).toBe(screen.getByLabelText("Weight"));
	});

	it("leaves the focus on a button inside an addon", async () => {
		const user = userEvent.setup();
		render(
			<InputGroup>
				<InputGroupInput aria-label="Weight" />
				<InputGroupAddon align="inline-end">
					<InputGroupButton>Reset</InputGroupButton>
				</InputGroupAddon>
			</InputGroup>,
		);

		await user.click(screen.getByRole("button", { name: "Reset" }));

		expect(screen.getByLabelText("Weight")).not.toHaveFocus();
	});
});
