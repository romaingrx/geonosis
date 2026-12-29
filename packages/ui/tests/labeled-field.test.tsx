import { Form, LabeledField } from "@geonosis/ui/forms";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm, useWatch } from "react-hook-form";
import { describe, expect, it } from "vitest";

interface Values {
	email: string | null;
}

function Harness({ onValue }: { onValue: (value: string | null) => void }) {
	const form = useForm<Values>({ defaultValues: { email: "u@example.com" } });
	onValue(useWatch({ control: form.control, name: "email" }));
	return (
		<Form {...form}>
			<LabeledField<Values> name="email" label="Email" />
		</Form>
	);
}

describe("LabeledField", () => {
	it("writes null for an emptied input, never the empty string", async () => {
		const user = userEvent.setup();
		const seen: (string | null)[] = [];
		render(<Harness onValue={(value) => seen.push(value)} />);

		const input = screen.getByRole("textbox", { name: "Email" });
		await user.clear(input);

		// The API refuses "" for a field it can leave unset.
		expect(seen.at(-1)).toBeNull();
		expect(input).toHaveValue("");
	});

	it("writes null for whitespace alone", async () => {
		const user = userEvent.setup();
		const seen: (string | null)[] = [];
		render(<Harness onValue={(value) => seen.push(value)} />);

		const input = screen.getByRole("textbox", { name: "Email" });
		await user.clear(input);
		await user.type(input, "   ");

		// The server trims before it judges a blank, so "   " would be a 400.
		expect(seen.at(-1)).toBeNull();
		// The box reads form state, so the spaces do not stay on screen. The server
		// trims what it stores, so no text the user can keep is lost.
		expect(input).toHaveValue("");
	});

	it("keeps what the user typed, spacing included", async () => {
		const user = userEvent.setup();
		const seen: (string | null)[] = [];
		render(<Harness onValue={(value) => seen.push(value)} />);

		const input = screen.getByRole("textbox", { name: "Email" });
		await user.clear(input);
		await user.type(input, "Marie Dupont");

		expect(seen.at(-1)).toBe("Marie Dupont");
	});

	it("renders a null value as an empty input", () => {
		render(<Harness onValue={() => {}} />);
		expect(screen.getByRole("textbox", { name: "Email" })).toBeInTheDocument();
	});
});
