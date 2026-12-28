/**
 * Every probe mounts under a fixed `TimeZoneProvider` (Asia/Kolkata, no
 * DST), so instants are exact ISO strings whatever zone the runner uses.
 */

import type { DateIntent } from "@geonosis/ui/components/date-picker";
import { TimeZoneProvider } from "@geonosis/ui/components/timezone";
import { DateTimeField, Form } from "@geonosis/ui/forms";
import type { TimeFormat } from "@geonosis/ui/lib/date";
import { parseTimeZone } from "@geonosis/ui/lib/timezone";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { setupViewport } from "@geonosis/ui/testing/viewport";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type UseFormReturn, useForm, useWatch } from "react-hook-form";
import { describe, expect, it } from "vitest";

interface Values {
	at: string | null;
}

interface ProbeProps {
	defaultValue?: string | null;
	clearable?: boolean;
	placeholder?: string;
	timeFormat?: TimeFormat;
	intent?: DateIntent;
	expose?: (form: UseFormReturn<Values>) => void;
}

/** 2026-04-15 14:30 in Asia/Kolkata. */
const STORED = "2026-04-15T09:00:00.000Z";
/** 2026-04-15 14:30:37.123 in Asia/Kolkata; the clock shows no seconds. */
const STORED_WITH_SECONDS = "2026-04-15T09:00:37.123Z";

function Probe({
	defaultValue = null,
	clearable,
	placeholder,
	timeFormat = "24h",
	intent = "event",
	expose,
}: ProbeProps) {
	const form = useForm<Values>({
		defaultValues: { at: defaultValue },
		mode: "onSubmit",
	});
	expose?.(form);
	const value = useWatch({ control: form.control, name: "at" });
	return (
		<TimeZoneProvider
			timeZone={parseTimeZone("Asia/Kolkata")}
			timeFormat={timeFormat}
		>
			<Form {...form}>
				<DateTimeField<Values>
					name="at"
					intent={intent}
					label="Starts at"
					description="When it begins"
					placeholder={placeholder}
					clearable={clearable}
				/>
				<output data-testid="value">{value ?? "NULL"}</output>
			</Form>
		</TimeZoneProvider>
	);
}

function committedValue(): string {
	return screen.getByTestId("value").textContent;
}

/** Day buttons are labelled "Monday, April 20, 2026". */
async function pickDay(user: ReturnType<typeof userEvent.setup>, day: number) {
	const grid = screen.getByRole("grid");
	const name = new RegExp(`\\b${day},`);
	await user.click(within(grid).getByRole("button", { name }));
}

const timeInput = () => screen.getByRole("textbox", { name: "Time" });

function typeTime(text: string) {
	fireEvent.change(timeInput(), { target: { value: text } });
	fireEvent.blur(timeInput());
}

describe("DateTimeField", () => {
	it("renders the label and description", () => {
		render(<Probe />);
		expect(screen.getByText("Starts at")).toBeInTheDocument();
		expect(screen.getByText("When it begins")).toBeInTheDocument();
	});

	it("has no axe violations, closed and open", async () => {
		const user = userEvent.setup();
		const { container } = render(<Probe defaultValue={STORED} clearable />);
		await expectNoAxeViolations(container);

		await user.click(screen.getByRole("button"));

		await expectNoAxeViolations(await screen.findByRole("dialog"));
	});

	it("shows the placeholder when empty", () => {
		render(<Probe placeholder="Pick a time" />);
		expect(screen.getByRole("button")).toHaveTextContent("Pick a time");
	});

	it("renders a stored instant in the preferred zone and hour cycle", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={STORED} timeFormat="12h" />);
		const trigger = screen.getByRole("button");
		expect(trigger).toHaveTextContent("Apr 15, 2026, 2:30 PM");
		await user.click(trigger);
		expect(timeInput()).toHaveValue("2:30 PM");
	});

	it("shows the 24h clock when preferred", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={STORED} timeFormat="24h" />);
		expect(screen.getByRole("button")).toHaveTextContent("Apr 15, 2026, 14:30");
		await user.click(screen.getByRole("button"));
		expect(timeInput()).toHaveValue("14:30");
	});

	it("preserves the time when the day changes", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={STORED} />);
		await user.click(screen.getByRole("button"));
		await pickDay(user, 20);
		expect(committedValue()).toBe("2026-04-20T09:00:00.000Z");
	});

	it("preserves the day when the time changes", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={STORED} />);
		await user.click(screen.getByRole("button"));
		typeTime("08:05");
		expect(committedValue()).toBe("2026-04-15T02:35:00.000Z");
	});

	it("accepts 12h notation typed into a 24h clock", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={STORED} />);
		await user.click(screen.getByRole("button"));
		typeTime("8:05 pm");
		expect(committedValue()).toBe("2026-04-15T14:35:00.000Z");
		expect(timeInput()).toHaveValue("20:05");
	});

	it("keeps the committed instant when the time text is malformed", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={STORED} />);
		await user.click(screen.getByRole("button"));
		typeTime("12:");
		expect(committedValue()).toBe(STORED);
		expect(timeInput()).toHaveAttribute("aria-invalid", "true");
		expect(timeInput()).toHaveAccessibleDescription(
			"Enter a time such as 09:00.",
		);
	});

	it("applies the 09:00 business-day default in the preferred zone when a day is picked first", async () => {
		const user = userEvent.setup();
		render(<Probe placeholder="Pick a time" />);
		await user.click(screen.getByRole("button"));
		expect(timeInput()).toHaveAttribute("placeholder", "09:00");
		await pickDay(user, 10);
		const committed = new Date(committedValue());
		expect(committed.toISOString()).toMatch(/-10T03:30:00\.000Z$/);
	});

	it("clears to null when clearable", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={STORED} clearable />);
		await user.click(screen.getByRole("button"));
		await user.click(screen.getByRole("button", { name: "Clear" }));
		expect(screen.getByTestId("value")).toHaveTextContent("NULL");
	});

	it("keeps the instant when the selected day is picked again", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={STORED_WITH_SECONDS} clearable />);
		await user.click(screen.getByRole("button"));
		await pickDay(user, 15);
		expect(committedValue()).toBe(STORED_WITH_SECONDS);
	});

	it("keeps the instant when the time field loses focus unchanged", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={STORED_WITH_SECONDS} />);
		await user.click(screen.getByRole("button"));
		await user.click(timeInput());
		await user.tab();
		expect(committedValue()).toBe(STORED_WITH_SECONDS);
	});

	it("sets the time from a chip and keeps the day", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={STORED} />);
		await user.click(screen.getByRole("button"));
		await user.click(screen.getByRole("button", { name: "17:00" }));
		expect(committedValue()).toBe("2026-04-15T11:30:00.000Z");
		expect(screen.getByRole("button", { name: "17:00" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
	});

	it("sets the day from a typed date in the locale order", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={STORED} />);
		await user.click(screen.getByRole("button"));
		const field = screen.getByRole("textbox", { name: "Date" });
		await user.clear(field);
		await user.type(field, "04/20/2026{Enter}");
		expect(committedValue()).toBe("2026-04-20T09:00:00.000Z");
	});

	it("shows the month of a typed day while the picker stays open", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={STORED} />);
		await user.click(screen.getByRole("button"));
		const field = screen.getByRole("textbox", { name: "Date" });
		await user.clear(field);
		await user.type(field, "12/24/2019{Enter}");
		expect(screen.getByRole("grid", { name: "December 2019" })).toBeVisible();
	});

	it("shows a deadline due tomorrow as relative text without a tone", () => {
		const inOneDay = new Date(Date.now() + 86_400_000).toISOString();
		render(<Probe intent="deadline" defaultValue={inOneDay} />);
		const label = screen.getByText(/^tomorrow, /);
		expect(label).not.toHaveClass("text-warning");
		expect(label).not.toHaveClass("text-danger");
	});

	it("moves the focus to the trigger when the error asks for it", () => {
		const exposed: { form?: UseFormReturn<Values> } = {};
		render(
			<Probe
				expose={(f) => {
					exposed.form = f;
				}}
			/>,
		);
		const { form } = exposed;
		if (!form) throw new Error("The probe did not expose its form.");

		act(() => {
			form.setError("at", { message: "Pick a time" }, { shouldFocus: true });
		});

		expect(screen.getByRole("button")).toHaveFocus();
	});
});

describe("DateTimeField on a phone", () => {
	setupViewport({ initial: "mobile" });

	it("picks a day in a sheet", async () => {
		const user = userEvent.setup();
		render(<Probe defaultValue={STORED} />);

		await user.click(screen.getByRole("button"));
		const sheet = await screen.findByRole("dialog", { name: "Date and time" });
		expect(within(sheet).getByRole("grid")).toBeVisible();
		await pickDay(user, 20);

		expect(committedValue()).toBe("2026-04-20T09:00:00.000Z");
	});
});
