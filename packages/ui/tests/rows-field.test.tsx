import { Form, LabeledField, RowsField, useZodForm } from "@geonosis/ui/forms";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { z } from "zod";

const schema = z.object({
	steps: z.array(z.object({ name: z.string().nullable() })),
});
type Steps = z.input<typeof schema>;

function StepsForm() {
	const form = useZodForm(schema, { steps: [{ name: "Read" }] });
	return (
		<Form {...form}>
			<RowsField<Steps, "steps">
				name="steps"
				rowLabel={(position) => `Step ${position}`}
				addLabel="Add a step"
				removeLabel={(position) => `Remove step ${position}`}
				emptyRow={{ name: null }}
			>
				{(path) => <LabeledField<Steps> name={`${path}.name`} label="Name" />}
			</RowsField>
		</Form>
	);
}

const names = () => screen.getAllByRole("textbox", { name: "Name" });

it("moves the focus to a new row, and keeps it when a row goes", async () => {
	const user = userEvent.setup();
	render(<StepsForm />);
	const add = screen.getByRole("button", { name: "Add a step" });
	await user.click(add);
	expect(names()[1]).toHaveFocus();
	await user.keyboard("Write");
	await user.click(screen.getByRole("button", { name: "Remove step 1" }));
	expect(names()).toHaveLength(1);
	expect(names()[0]).toHaveValue("Write");
	expect(add).toHaveFocus();
});

it("keeps the last row", () => {
	render(<StepsForm />);
	expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
});
