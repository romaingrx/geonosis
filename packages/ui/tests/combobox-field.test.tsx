import { ComboboxField, Form } from "@geonosis/ui/forms";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { act, render, screen, waitFor } from "@testing-library/react";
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

function Probe({
	emptyLabel,
	expose,
}: {
	emptyLabel?: string;
	expose?: (form: UseFormReturn<Values>) => void;
}) {
	const form = useForm<Values>({ defaultValues: { pick: "a" } });
	expose?.(form);
	const value = useWatch({ control: form.control, name: "pick" });
	return (
		<Form {...form}>
			<ComboboxField<Values>
				name="pick"
				label="Pick one"
				description="Choose a value"
				options={OPTIONS}
				placeholder="Search"
				emptyLabel={emptyLabel}
			/>
			<output data-testid="value">{value ?? "EMPTY"}</output>
		</Form>
	);
}

describe("ComboboxField", () => {
	it("filters the choices with the search, and writes the picked value", async () => {
		const user = userEvent.setup();
		const { container } = render(<Probe />);
		const trigger = screen.getByRole("combobox", { name: "Pick one" });
		expect(trigger).toHaveTextContent("Alpha");
		expect(trigger).toHaveAccessibleDescription("Choose a value");
		await expectNoAxeViolations(container);

		await user.click(trigger);
		await user.type(await screen.findByPlaceholderText("Search"), "bet");
		await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
		await user.click(screen.getByRole("option", { name: "Beta" }));

		expect(screen.getByTestId("value")).toHaveTextContent("b");
	});

	it("writes null for the empty choice", async () => {
		const user = userEvent.setup();
		render(<Probe emptyLabel="None" />);

		await user.click(screen.getByRole("combobox", { name: "Pick one" }));
		await user.click(await screen.findByRole("option", { name: "None" }));

		expect(screen.getByTestId("value")).toHaveTextContent("EMPTY");
		expect(
			screen.getByRole("combobox", { name: "Pick one" }),
		).toHaveTextContent("None");
	});

	it("links an error to the trigger", () => {
		let form: UseFormReturn<Values> | undefined;
		render(<Probe expose={(exposed) => (form = exposed)} />);

		act(() => form?.setError("pick", { message: "Wrong pick" }));

		const trigger = screen.getByRole("combobox", { name: "Pick one" });
		expect(trigger).toHaveAttribute("aria-invalid", "true");
		expect(trigger).toHaveAccessibleDescription(/Wrong pick/);
	});
});
