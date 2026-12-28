import { ToggleChips } from "@geonosis/ui/components/toggle-chips";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const OPTIONS = [
	{ value: "front", label: "Front" },
	{ value: "rear", label: "Rear" },
	{ value: "top", label: "Top" },
] as const;

describe("ToggleChips", () => {
	it("reports the selection in the order of the options", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(
			<ToggleChips
				value={["top"]}
				options={OPTIONS}
				onChange={onChange}
				aria-label="Impact areas"
			/>,
		);

		await user.click(screen.getByRole("button", { name: "Front" }));

		expect(onChange).toHaveBeenCalledWith(["front", "top"]);
	});

	it("removes a chosen option", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(
			<ToggleChips
				value={["front", "top"]}
				options={OPTIONS}
				onChange={onChange}
				aria-label="Impact areas"
			/>,
		);
		const front = screen.getByRole("button", { name: "Front" });
		expect(front).toHaveAttribute("aria-pressed", "true");

		await user.click(front);

		expect(onChange).toHaveBeenCalledWith(["top"]);
	});

	it("takes one Tab stop and moves the focus with the arrow keys", async () => {
		const user = userEvent.setup();
		render(
			<>
				<ToggleChips
					value={[]}
					options={OPTIONS}
					onChange={vi.fn()}
					aria-label="Impact areas"
				/>
				<button type="button">After</button>
			</>,
		);

		await user.tab();
		expect(screen.getByRole("button", { name: "Front" })).toHaveFocus();
		await user.keyboard("{ArrowRight}");
		expect(screen.getByRole("button", { name: "Rear" })).toHaveFocus();
		await user.keyboard("{ArrowLeft}{ArrowLeft}");
		expect(screen.getByRole("button", { name: "Top" })).toHaveFocus();

		await user.tab();
		expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
	});

	it("toggles the focused chip with Space and Enter, in option order", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(
			<ToggleChips
				value={["top"]}
				options={OPTIONS}
				onChange={onChange}
				aria-label="Impact areas"
			/>,
		);

		await user.tab();
		await user.keyboard("{ArrowLeft}{ArrowLeft}");
		expect(screen.getByRole("button", { name: "Rear" })).toHaveFocus();
		await user.keyboard(" ");
		expect(onChange).toHaveBeenLastCalledWith(["rear", "top"]);

		await user.keyboard("{ArrowLeft}{Enter}");
		expect(onChange).toHaveBeenLastCalledWith(["front", "top"]);
	});
});
