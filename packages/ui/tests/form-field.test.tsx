import { Form, FormError, LabeledField } from "@geonosis/ui/forms";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { act, render, screen } from "@testing-library/react";
import { type UseFormReturn, useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

interface Values {
	email: string | null;
}

function Harness({
	description,
	expose,
}: {
	description?: string;
	expose?: (form: UseFormReturn<Values>) => void;
}) {
	const form = useForm<Values>({ defaultValues: { email: null } });
	expose?.(form);
	return (
		<Form {...form}>
			<LabeledField<Values>
				name="email"
				label="Email"
				description={description}
			/>
		</Form>
	);
}

function renderHarness(description?: string): UseFormReturn<Values> {
	const exposed: { form?: UseFormReturn<Values> } = {};
	render(
		<Harness
			description={description}
			expose={(form) => {
				exposed.form = form;
			}}
		/>,
	);
	if (!exposed.form) throw new Error("The harness did not expose its form.");
	return exposed.form;
}

/** The text of each element that `aria-describedby` names, in order. */
function describedBy(element: HTMLElement): string[] {
	const ids = element.getAttribute("aria-describedby");
	if (ids === null) return [];
	return ids.split(" ").map((id) => {
		const target = document.getElementById(id);
		if (target === null) throw new Error(`No element on screen has id ${id}.`);
		return target.textContent;
	});
}

describe("FormField", () => {
	it("names no description when the field has none and is valid", () => {
		renderHarness();
		const input = screen.getByRole("textbox", { name: "Email" });
		expect(input).not.toHaveAttribute("aria-describedby");
		expect(input).not.toHaveAttribute("aria-invalid");
	});

	it("names the description that is on screen", () => {
		renderHarness("Work address");
		expect(describedBy(screen.getByRole("textbox", { name: "Email" }))).toEqual(
			["Work address"],
		);
	});

	it("names the error alone when the field has no description", () => {
		const form = renderHarness();
		act(() => {
			form.setError("email", { message: "Enter an email" });
		});
		const input = screen.getByRole("textbox", { name: "Email" });
		expect(describedBy(input)).toEqual(["Enter an email"]);
		expect(input).toHaveAttribute("aria-invalid", "true");
	});

	it("names the description and the error, and drops the error once cleared", () => {
		const form = renderHarness("Work address");
		const input = screen.getByRole("textbox", { name: "Email" });

		act(() => {
			form.setError("email", { message: "Enter an email" });
		});
		expect(describedBy(input)).toEqual(["Work address", "Enter an email"]);

		act(() => {
			form.clearErrors("email");
		});
		expect(describedBy(input)).toEqual(["Work address"]);
		expect(input).not.toHaveAttribute("aria-invalid");
	});

	it("has no axe violations with a description and an error", async () => {
		const exposed: { form?: UseFormReturn<Values> } = {};
		const { container } = render(
			<Harness
				description="Work address"
				expose={(form) => {
					exposed.form = form;
				}}
			/>,
		);
		act(() => {
			exposed.form?.setError("email", { message: "Enter an email" });
		});
		await expectNoAxeViolations(container);
	});

	it("refuses a part outside a field", () => {
		const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			expect(() => render(<FormError />)).toThrow(
				"<FormError> must be inside a <FormField>.",
			);
		} finally {
			quiet.mockRestore();
		}
	});
});
