import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { SelectControl } from "../src/forms/select-control";

const OPTIONS = [
	{ value: "a", label: "Alpha" },
	{ value: "b", label: "Beta" },
] as const;

/** A select that keeps each pick, from the stored value `first`. */
function Stored({
	first,
	onChange,
}: {
	first: string;
	onChange: (value: string | null) => void;
}) {
	const [value, setValue] = useState<string | null>(first);
	return (
		<SelectControl
			label="Pick one"
			value={value}
			options={OPTIONS}
			retiredLabel={(retired) => `${retired} (retired)`}
			onValueChange={(next) => {
				onChange(next);
				setValue(next);
			}}
		/>
	);
}

async function optionLabels(
	user: ReturnType<typeof userEvent.setup>,
): Promise<string[]> {
	await user.click(screen.getByRole("combobox", { name: "Pick one" }));
	const options = await screen.findAllByRole("option");
	return options.map((option) => option.textContent);
}

describe("SelectControl", () => {
	it("shows a stored value that no option holds as retired", async () => {
		const user = userEvent.setup();
		render(<Stored first="gone" onChange={() => {}} />);

		expect(
			screen.getByRole("combobox", { name: "Pick one" }),
		).toHaveTextContent("gone (retired)");
		expect(await optionLabels(user)).toEqual([
			"Alpha",
			"Beta",
			"gone (retired)",
		]);
	});

	it("adds no retired option for a value that an option holds", async () => {
		const user = userEvent.setup();
		render(<Stored first="a" onChange={() => {}} />);

		expect(await optionLabels(user)).toEqual(["Alpha", "Beta"]);
	});

	it("sends only the pick when the member leaves a retired value", async () => {
		const onChange = vi.fn<(value: string | null) => void>();
		const user = userEvent.setup();
		render(<Stored first="gone" onChange={onChange} />);

		await user.click(screen.getByRole("combobox", { name: "Pick one" }));
		await user.click(await screen.findByRole("option", { name: "Alpha" }));

		expect(onChange.mock.calls).toEqual([["a"]]);
		expect(
			screen.getByRole("combobox", { name: "Pick one" }),
		).toHaveTextContent("Alpha");
		expect(await optionLabels(user)).toEqual(["Alpha", "Beta"]);
	});

	it("sends nothing when the member picks the retired value again", async () => {
		const onChange = vi.fn<(value: string | null) => void>();
		const user = userEvent.setup();
		render(<Stored first="gone" onChange={onChange} />);

		await user.click(screen.getByRole("combobox", { name: "Pick one" }));
		await user.click(
			await screen.findByRole("option", { name: "gone (retired)" }),
		);

		expect(onChange).not.toHaveBeenCalled();
	});

	it("refuses a retired value next to an empty choice", () => {
		expect(() =>
			render(
				<SelectControl
					label="Pick one"
					value="gone"
					options={[{ value: null, label: "None" }, ...OPTIONS]}
					retiredLabel={(retired) => `${retired} (retired)`}
					onValueChange={() => {}}
				/>,
			),
		).toThrow("A select with a retired value has no empty choice.");
	});

	it("shows no retired option without the opt-in", async () => {
		const user = userEvent.setup();
		render(
			<SelectControl
				label="Pick one"
				value="gone"
				options={OPTIONS}
				onValueChange={() => {}}
			/>,
		);

		expect(await optionLabels(user)).toEqual(["Alpha", "Beta"]);
	});
});
