import { Field, FieldSelect } from "@geonosis/ui/forms";
import { Input } from "@geonosis/ui/input";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

const OPTIONS = [
	{ value: null, label: "None" },
	{ value: "a", label: "Alpha" },
];

function SelectProbe() {
	const [value, setValue] = useState<string | null>(null);
	return (
		<>
			<FieldSelect
				label="Pick one"
				value={value}
				options={OPTIONS}
				onValueChange={setValue}
			/>
			<output data-testid="value">{value ?? "EMPTY"}</output>
		</>
	);
}

describe("Field", () => {
	it("labels the control and marks it invalid with the error", async () => {
		const { container } = render(
			<Field label="Title" description="Shown on the task" error="Too short">
				<Input />
			</Field>,
		);

		const input = screen.getByRole("textbox", { name: "Title" });
		expect(input).toHaveAttribute("aria-invalid", "true");
		expect(input).toHaveAccessibleDescription(/Too short/);
		await expectNoAxeViolations(container);
	});
});

describe("FieldSelect", () => {
	it("labels the trigger and sends the picked value", async () => {
		const user = userEvent.setup();
		const { container } = render(<SelectProbe />);

		await user.click(screen.getByRole("combobox", { name: "Pick one" }));
		await user.click(await screen.findByRole("option", { name: "Alpha" }));

		expect(screen.getByTestId("value")).toHaveTextContent("a");
		await expectNoAxeViolations(container);
	});
});
