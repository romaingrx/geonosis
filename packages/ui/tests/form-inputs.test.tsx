import { activateLocale } from "@geonosis/i18n/activate";
import { DecimalField, Form, TextareaField } from "@geonosis/ui/forms";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type UseFormReturn, useForm } from "react-hook-form";
import { describe, expect, it, onTestFinished } from "vitest";

interface Values {
	notes: string | null;
	rate: string | null;
}

function Harness({
	expose,
}: {
	expose: (form: UseFormReturn<Values>) => void;
}) {
	const form = useForm<Values>({
		defaultValues: { notes: null, rate: null },
	});
	expose(form);
	return (
		<Form {...form}>
			<TextareaField<Values>
				name="notes"
				label="Notes"
				description="Internal only"
			/>
			<DecimalField<Values> name="rate" label="Hourly rate" suffix="CHF" />
		</Form>
	);
}

describe("<DecimalField>", () => {
	it("keeps the typed text and follows a form reset", async () => {
		const user = userEvent.setup();
		const exposed: { form?: UseFormReturn<Values> } = {};
		render(
			<Harness
				expose={(form) => {
					exposed.form = form;
				}}
			/>,
		);
		const input = screen.getByRole("textbox", { name: "Hourly rate" });

		await user.type(input, "1.234,56");
		expect(input).toHaveValue("1.234,56");
		expect(exposed.form?.getValues("rate")).toBe("1234.56");

		act(() => exposed.form?.reset({ notes: null, rate: "7.00" }));
		expect(input).toHaveValue("7.00");
		act(() => exposed.form?.setValue("rate", null));
		expect(input).toHaveValue("");
	});

	it("shows a stored value with the separator of the locale", async () => {
		await activateLocale("fr");
		onTestFinished(() => activateLocale("en"));
		const exposed: { form?: UseFormReturn<Values> } = {};
		render(
			<Harness
				expose={(form) => {
					exposed.form = form;
				}}
			/>,
		);

		act(() => exposed.form?.reset({ notes: null, rate: "7.50" }));

		expect(screen.getByRole("textbox", { name: "Hourly rate" })).toHaveValue(
			"7,50",
		);
	});
});

describe("Form inputs", () => {
	it("have no axe violations, valid and with errors", async () => {
		const exposed: { form?: UseFormReturn<Values> } = {};
		const { container } = render(
			<Harness
				expose={(form) => {
					exposed.form = form;
				}}
			/>,
		);
		await expectNoAxeViolations(container);

		act(() => {
			exposed.form?.setError("notes", { message: "Add a note" });
			exposed.form?.setError("rate", { message: "Enter a rate" });
		});
		await expectNoAxeViolations(container);
	});
});
