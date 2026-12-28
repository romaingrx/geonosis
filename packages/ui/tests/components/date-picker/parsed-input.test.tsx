import {
	type ClockTime,
	formatClockTime,
	parseClockTime,
} from "@geonosis/ui/lib/date";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ParsedInput } from "../../../src/components/date-picker/parsed-input";

function renderInput(value: ClockTime | null) {
	const onCommit = vi.fn();
	render(
		<ParsedInput
			aria-label="Time"
			value={value}
			format={(time) => formatClockTime(time, "12h")}
			parse={parseClockTime}
			onCommit={onCommit}
			placeholder="9:00 AM"
			hint="Enter a time such as 9:00 AM."
		/>,
	);
	return { input: screen.getByRole("textbox", { name: "Time" }), onCommit };
}

describe("ParsedInput", () => {
	it("reverts a draft on Escape without committing", () => {
		const { input, onCommit } = renderInput({ hour: 14, minute: 30 });
		expect(input).toHaveValue("2:30 PM");
		fireEvent.change(input, { target: { value: "5" } });
		fireEvent.keyDown(input, { key: "Escape" });
		expect(input).toHaveValue("2:30 PM");
		expect(onCommit).not.toHaveBeenCalled();
	});

	it("commits a parsed value on Enter and leaves a blank draft alone", () => {
		const { input, onCommit } = renderInput(null);
		fireEvent.change(input, { target: { value: "" } });
		fireEvent.blur(input);
		fireEvent.change(input, { target: { value: "5:45 pm" } });
		fireEvent.keyDown(input, { key: "Enter" });
		expect(onCommit).toHaveBeenCalledExactlyOnceWith({ hour: 17, minute: 45 });
	});

	it("does not commit on a blur with no edit", () => {
		const { input, onCommit } = renderInput({ hour: 14, minute: 30 });
		fireEvent.blur(input);
		expect(onCommit).not.toHaveBeenCalled();
	});

	it("shows the hint for text that does not parse", () => {
		const { input, onCommit } = renderInput({ hour: 14, minute: 30 });
		fireEvent.change(input, { target: { value: "25:00" } });
		fireEvent.blur(input);
		expect(input).toHaveAttribute("aria-invalid", "true");
		expect(input).toHaveAccessibleDescription("Enter a time such as 9:00 AM.");
		expect(onCommit).not.toHaveBeenCalled();
	});
});
