import { SegmentedControl } from "@geonosis/ui/components/segmented-control";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

const OPTIONS = [
	{ value: "low", label: "Low" },
	{ value: "medium", label: "Medium" },
	{ value: "high", label: "High" },
] as const;

type Level = (typeof OPTIONS)[number]["value"];

function Controlled({ onChange }: { onChange: (value: Level) => void }) {
	const [value, setValue] = useState<Level>("low");
	return (
		<>
			<SegmentedControl
				value={value}
				options={OPTIONS}
				aria-label="Level"
				onChange={(next) => {
					setValue(next);
					onChange(next);
				}}
			/>
			<button type="button">After</button>
		</>
	);
}

function segment(name: string) {
	return screen.getByRole("button", { name });
}

describe("SegmentedControl", () => {
	it("takes one Tab stop", async () => {
		const user = userEvent.setup();
		render(<Controlled onChange={vi.fn()} />);

		await user.tab();
		expect(segment("Low")).toHaveFocus();

		await user.tab();
		expect(segment("After")).toHaveFocus();
	});

	it("moves the focus with ArrowRight and selects with Space", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(<Controlled onChange={onChange} />);

		await user.tab();
		await user.keyboard("{ArrowRight}");

		expect(segment("Medium")).toHaveFocus();
		expect(segment("Medium")).toHaveAttribute("aria-pressed", "false");
		expect(segment("Low")).toHaveAttribute("aria-pressed", "true");
		expect(onChange).not.toHaveBeenCalled();

		await user.keyboard(" ");

		expect(segment("Medium")).toHaveAttribute("aria-pressed", "true");
		expect(onChange).toHaveBeenCalledExactlyOnceWith("medium");
	});

	it("keeps the value when the user presses the selected segment", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(<Controlled onChange={onChange} />);

		await user.click(segment("Low"));

		expect(segment("Low")).toHaveAttribute("aria-pressed", "true");
		expect(onChange).not.toHaveBeenCalled();
	});
});
