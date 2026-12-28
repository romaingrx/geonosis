import { activateLocale } from "@geonosis/i18n/activate";
import {
	type DateIntent,
	DatePicker,
} from "@geonosis/ui/components/date-picker";
import { TimeZoneProvider } from "@geonosis/ui/components/timezone";
import { type CalendarDay, zonedMoment } from "@geonosis/ui/lib/calendar-day";
import { parseTimeZone } from "@geonosis/ui/lib/timezone";
import { setupViewport } from "@geonosis/ui/testing/viewport";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

const ZONE = "Asia/Kolkata";

interface ProbeProps {
	initial?: CalendarDay | null;
	intent?: DateIntent;
	clearable?: boolean;
}

function Probe({ initial = null, intent = "event", clearable }: ProbeProps) {
	const [value, setValue] = useState(initial);
	return (
		<TimeZoneProvider timeZone={parseTimeZone(ZONE)} timeFormat="24h">
			<DatePicker
				intent={intent}
				value={value}
				onChange={setValue}
				placeholder="Pick a date"
				clearable={clearable}
			/>
			<output data-testid="value">{value ?? "NULL"}</output>
		</TimeZoneProvider>
	);
}

const committedValue = () => screen.getByTestId("value").textContent;
const trigger = () => screen.getByRole("button");

/** Day buttons are labelled "Monday, April 20, 2026". */
async function pickDay(user: ReturnType<typeof userEvent.setup>, day: number) {
	const grid = screen.getByRole("grid");
	const name = new RegExp(`\\b${day},`);
	await user.click(within(grid).getByRole("button", { name }));
}

describe("DatePicker", () => {
	afterEach(() => activateLocale("en"));

	it("shows a day with no time", () => {
		render(<Probe initial="2026-04-15" />);
		expect(trigger()).toHaveTextContent(/^Apr 15, 2026$/);
	});

	it("keeps the popover slot, so the calendar takes the popover background", async () => {
		const user = userEvent.setup();
		render(<Probe />);
		await user.click(trigger());
		expect(screen.getByRole("dialog")).toHaveAttribute(
			"data-slot",
			"popover-content",
		);
	});

	it("saves a picked day and closes", async () => {
		const user = userEvent.setup();
		render(<Probe initial="2026-04-15" />);
		await user.click(trigger());
		await pickDay(user, 20);
		expect(committedValue()).toBe("2026-04-20");
		await waitFor(() => expect(screen.queryByRole("grid")).toBeNull());
	});

	it("closes when the current day is picked again", async () => {
		const user = userEvent.setup();
		render(<Probe initial="2026-04-15" />);
		await user.click(trigger());
		await pickDay(user, 15);
		expect(committedValue()).toBe("2026-04-15");
		await waitFor(() => expect(screen.queryByRole("grid")).toBeNull());
	});

	it("reads a typed day in the French order", async () => {
		await activateLocale("fr");
		const user = userEvent.setup();
		render(<Probe />);
		await user.click(trigger());
		await user.type(screen.getByRole("textbox"), "15/04/2019{Enter}");
		expect(committedValue()).toBe("2019-04-15");
	});

	it("clears to null when clearable", async () => {
		const user = userEvent.setup();
		render(<Probe initial="2026-04-15" clearable />);
		await user.click(trigger());
		await user.click(screen.getByRole("button", { name: "Clear" }));
		expect(committedValue()).toBe("NULL");
	});

	it("shows an overdue deadline as relative text in the danger tone", () => {
		const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000);
		render(
			<Probe intent="deadline" initial={zonedMoment(twoDaysAgo, ZONE).day} />,
		);
		expect(screen.getByText("2 days ago")).toHaveClass("text-destructive");
	});
});

describe("DatePicker on a phone", () => {
	setupViewport({ initial: "mobile" });

	it("picks a day in a sheet, with no field focused", async () => {
		const user = userEvent.setup();
		render(<Probe initial="2026-04-15" />);
		await user.click(trigger());
		const sheet = await screen.findByRole("dialog", { name: "Date" });
		expect(sheet).toHaveAttribute("data-slot", "drawer-content");
		expect(
			within(sheet).getByRole("textbox", { name: "Date" }),
		).not.toHaveFocus();
		await pickDay(user, 20);
		expect(committedValue()).toBe("2026-04-20");
	});
});
