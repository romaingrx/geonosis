import { NullableInlineSelect } from "@geonosis/ui/components/inline-edit";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

type Stage = "open" | "closed";

const OPTIONS = [
	{ value: "open", label: "Open" },
	{ value: "closed", label: "Closed" },
] as const;

describe("NullableInlineSelect", () => {
	it("shows the null label for a null value", () => {
		render(
			<NullableInlineSelect<Stage>
				value={null}
				options={OPTIONS}
				onChange={() => {}}
				nullLabel="No stage"
				ariaLabel="Stage"
			/>,
		);
		expect(screen.getByRole("combobox", { name: "Stage" })).toHaveTextContent(
			"No stage",
		);
	});

	it("writes null for the null option and a value for the others", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn<(next: Stage | null) => void>();
		const { rerender } = render(
			<NullableInlineSelect<Stage>
				value="open"
				options={OPTIONS}
				onChange={onChange}
				nullLabel="No stage"
				ariaLabel="Stage"
			/>,
		);

		await user.click(screen.getByRole("combobox", { name: "Stage" }));
		await user.click(await screen.findByRole("option", { name: "No stage" }));
		expect(onChange).toHaveBeenLastCalledWith(null);

		rerender(
			<NullableInlineSelect<Stage>
				value={null}
				options={OPTIONS}
				onChange={onChange}
				nullLabel="No stage"
				ariaLabel="Stage"
			/>,
		);
		await user.click(screen.getByRole("combobox", { name: "Stage" }));
		await user.click(await screen.findByRole("option", { name: "Closed" }));
		expect(onChange).toHaveBeenLastCalledWith("closed");
	});
});
