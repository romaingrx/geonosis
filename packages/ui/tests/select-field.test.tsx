/**
 * The load-bearing behaviour is the `null` bookkeeping, pinned here in both
 * directions: value → trigger text, and picking an option (or the clear
 * option) → form value.
 */

import { Form, SelectField } from "@geonosis/ui/forms";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type UseFormReturn, useForm, useWatch } from "react-hook-form";
import { describe, expect, it } from "vitest";

interface Values {
	pick: string | null;
}

const OPTIONS = [
	{ value: "a", label: "Alpha" },
	{ value: "b", label: "Beta" },
] as const;

interface ProbeProps {
	defaultValue?: string | null;
	emptyLabel?: string;
	placeholder?: string;
	/** Imperative handle so a test can drive form state (e.g. `setError`)
	 *  from outside the render. */
	expose?: (form: UseFormReturn<Values>) => void;
}

function Probe({
	defaultValue = null,
	emptyLabel,
	placeholder,
	expose,
}: ProbeProps) {
	const form = useForm<Values>({
		defaultValues: { pick: defaultValue },
		mode: "onSubmit",
	});
	expose?.(form);
	const value = useWatch({ control: form.control, name: "pick" });
	return (
		<Form {...form}>
			<SelectField<Values>
				name="pick"
				label="Pick one"
				description="Choose a value"
				options={OPTIONS}
				placeholder={placeholder}
				emptyLabel={emptyLabel}
			/>
			<output data-testid="value">{value ?? "EMPTY"}</output>
		</Form>
	);
}

describe("SelectField", () => {
	it("renders the label and description", () => {
		render(<Probe defaultValue="a" />);
		expect(screen.getByText("Pick one")).toBeInTheDocument();
		expect(screen.getByText("Choose a value")).toBeInTheDocument();
	});

	it("has no axe violations, closed and open", async () => {
		const user = userEvent.setup();
		const { container } = render(
			<Probe defaultValue="a" emptyLabel="No value" />,
		);
		await expectNoAxeViolations(container);

		await user.click(screen.getByRole("combobox"));

		await expectNoAxeViolations(await screen.findByRole("listbox"));
	});

	it("shows the selected option's label on the trigger", () => {
		render(<Probe defaultValue="b" />);
		expect(screen.getByRole("combobox")).toHaveTextContent("Beta");
	});

	it("shows the empty label when the value is null and the field is clearable", () => {
		render(<Probe defaultValue={null} emptyLabel="No value" />);
		expect(screen.getByRole("combobox")).toHaveTextContent("No value");
	});

	it("shows the placeholder when empty and not clearable", () => {
		render(<Probe defaultValue={null} placeholder="Select one" />);
		expect(screen.getByRole("combobox")).toHaveTextContent("Select one");
	});

	it("selecting an option writes its value to the form", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={null} placeholder="Select one" />);

		await user.click(screen.getByRole("combobox"));
		await user.click(await screen.findByRole("option", { name: "Alpha" }));

		expect(screen.getByTestId("value")).toHaveTextContent("a");
	});

	it("selecting the clear option writes null to the form", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue="a" emptyLabel="No value" />);
		expect(screen.getByTestId("value")).toHaveTextContent("a");

		await user.click(screen.getByRole("combobox"));
		await user.click(await screen.findByRole("option", { name: "No value" }));

		expect(screen.getByTestId("value")).toHaveTextContent("EMPTY");
	});

	it("prefers the empty label over the placeholder when clearable and empty", () => {
		// A clearable empty state maps to the "none" item, so the placeholder
		// can never surface. Pinned so the two aren't mistaken for layering.
		render(
			<Probe
				defaultValue={null}
				emptyLabel="No value"
				placeholder="Select one"
			/>,
		);
		const combobox = screen.getByRole("combobox");
		expect(combobox).toHaveTextContent("No value");
		expect(combobox).not.toHaveTextContent("Select one");
	});

	it("marks the trigger invalid and wires the message when the field errors", () => {
		let form: UseFormReturn<Values> | undefined;
		render(
			<Probe
				placeholder="Select one"
				expose={(f) => {
					form = f;
				}}
			/>,
		);
		const combobox = screen.getByRole("combobox");
		expect(combobox).not.toHaveAttribute("aria-invalid");
		expect(combobox).toHaveAccessibleDescription("Choose a value");

		act(() => {
			form?.setError("pick", { message: "Pick something" });
		});

		expect(combobox).toHaveAttribute("aria-invalid", "true");
		expect(combobox).toHaveAccessibleDescription(
			"Choose a value Pick something",
		);
	});

	it("focuses the trigger on a label click and keeps the popup closed", async () => {
		const user = userEvent.setup();
		render(<Probe placeholder="Select one" />);

		await user.click(screen.getByText("Pick one"));

		const combobox = screen.getByRole("combobox", { name: "Pick one" });
		expect(combobox).toHaveFocus();
		expect(combobox).toHaveAttribute("aria-expanded", "false");
		expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
	});

	it("submits null for the clear option", async () => {
		const user = userEvent.setup();
		const submitted: Values[] = [];
		function SubmitProbe() {
			const form = useForm<Values>({ defaultValues: { pick: "a" } });
			return (
				<Form {...form}>
					<form
						onSubmit={form.handleSubmit((values) => submitted.push(values))}
					>
						<SelectField<Values>
							name="pick"
							label="Pick one"
							options={OPTIONS}
							emptyLabel="No value"
						/>
						<button type="submit">Save</button>
					</form>
				</Form>
			);
		}
		render(<SubmitProbe />);

		await user.click(screen.getByRole("combobox"));
		await user.click(await screen.findByRole("option", { name: "No value" }));
		await user.click(screen.getByRole("button", { name: "Save" }));

		expect(submitted).toEqual([{ pick: null }]);
	});

	it("marks the field touched when the trigger loses the focus", async () => {
		const user = userEvent.setup();
		const exposed: { form?: UseFormReturn<Values> } = {};
		render(
			<Probe
				placeholder="Select one"
				expose={(f) => {
					exposed.form = f;
				}}
			/>,
		);
		const { form } = exposed;
		if (!form) throw new Error("The probe did not expose its form.");

		await user.tab();
		expect(screen.getByRole("combobox")).toHaveFocus();
		await user.tab();

		expect(form.getFieldState("pick").isTouched).toBe(true);
	});

	it("moves the focus to the trigger when the error asks for it", () => {
		const exposed: { form?: UseFormReturn<Values> } = {};
		render(
			<Probe
				placeholder="Select one"
				expose={(f) => {
					exposed.form = f;
				}}
			/>,
		);
		const { form } = exposed;
		if (!form) throw new Error("The probe did not expose its form.");

		act(() => {
			form.setError(
				"pick",
				{ message: "Pick something" },
				{ shouldFocus: true },
			);
		});

		expect(screen.getByRole("combobox")).toHaveFocus();
	});
});
