import {
	OptionalWholeNumberInput,
	WholeNumberInput,
} from "@geonosis/ui/components/number-input";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

function Days({ initial }: { initial: number }) {
	const [days, setDays] = useState(initial);
	return (
		<>
			<WholeNumberInput aria-label="Days" value={days} onChange={setDays} />
			<button type="button" onClick={() => setDays(initial)}>
				Reset
			</button>
		</>
	);
}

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

	it("shows a value that the form sets later", async () => {
		const user = userEvent.setup();
		render(<Days initial={3} />);
		const input = screen.getByRole("textbox", { name: "Days" });
		await user.clear(input);
		await user.type(input, "12");

		await user.click(screen.getByRole("button", { name: "Reset" }));

		expect(input).toHaveValue("3");
	});

	it.each(["007", "-", "1a", " "])(
		"keeps the text %j as typed",
		async (typed) => {
			const user = userEvent.setup();
			render(<Days initial={3} />);
			const input = screen.getByRole("textbox", { name: "Days" });
			await user.clear(input);

			await user.type(input, typed);

			expect(input).toHaveValue(typed);
		},
	);
});

describe("<OptionalWholeNumberInput>", () => {
	it("clears the text when the form clears the value", () => {
		const onChange = vi.fn();
		const { rerender } = render(
			<OptionalWholeNumberInput
				aria-label="Days"
				value={3}
				onChange={onChange}
			/>,
		);

		rerender(
			<OptionalWholeNumberInput
				aria-label="Days"
				value={null}
				onChange={onChange}
			/>,
		);

		expect(screen.getByRole("textbox", { name: "Days" })).toHaveValue("");
		expect(onChange).not.toHaveBeenCalled();
	});
});
