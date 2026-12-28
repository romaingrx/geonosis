import { Form, SwitchField } from "@geonosis/ui/forms";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type UseFormReturn, useForm, useWatch } from "react-hook-form";
import { describe, expect, it } from "vitest";

interface Values {
	is_approved: boolean;
}

function Harness({
	onValue,
	expose,
}: {
	onValue: (value: boolean) => void;
	expose?: (form: UseFormReturn<Values>) => void;
}) {
	const form = useForm<Values>({ defaultValues: { is_approved: false } });
	expose?.(form);
	onValue(useWatch({ control: form.control, name: "is_approved" }));
	return (
		<Form {...form}>
			<SwitchField<Values>
				name="is_approved"
				label="Approved"
				description="Reviewers you work with under agreement."
			/>
		</Form>
	);
}

describe("SwitchField", () => {
	it("labels the switch and writes the boolean back to form state", async () => {
		const user = userEvent.setup();
		const seen: boolean[] = [];
		render(<Harness onValue={(value) => seen.push(value)} />);

		const toggle = screen.getByRole("switch", { name: "Approved" });
		expect(toggle).toHaveAttribute("aria-checked", "false");
		expect(seen.at(-1)).toBe(false);

		await user.click(toggle);
		expect(toggle).toHaveAttribute("aria-checked", "true");
		expect(seen.at(-1)).toBe(true);
	});

	it("has no axe violations", async () => {
		const { container } = render(<Harness onValue={() => {}} />);
		await expectNoAxeViolations(container);
	});

	it("renders the description beside the label", () => {
		render(<Harness onValue={() => {}} />);
		expect(
			screen.getByText("Reviewers you work with under agreement."),
		).toBeInTheDocument();
	});

	it("marks the field touched when the switch loses the focus", async () => {
		const user = userEvent.setup();
		const exposed: { form?: UseFormReturn<Values> } = {};
		render(
			<Harness
				onValue={() => {}}
				expose={(f) => {
					exposed.form = f;
				}}
			/>,
		);
		const { form } = exposed;
		if (!form) throw new Error("The harness did not expose its form.");

		await user.tab();
		expect(screen.getByRole("switch", { name: "Approved" })).toHaveFocus();
		await user.tab();

		expect(form.getFieldState("is_approved").isTouched).toBe(true);
	});

	it("moves the focus to the switch when the error asks for it", () => {
		const exposed: { form?: UseFormReturn<Values> } = {};
		render(
			<Harness
				onValue={() => {}}
				expose={(f) => {
					exposed.form = f;
				}}
			/>,
		);
		const { form } = exposed;
		if (!form) throw new Error("The harness did not expose its form.");

		act(() => {
			form.setError(
				"is_approved",
				{ message: "Approve the reviewer" },
				{ shouldFocus: true },
			);
		});

		expect(screen.getByRole("switch", { name: "Approved" })).toHaveFocus();
	});
});
