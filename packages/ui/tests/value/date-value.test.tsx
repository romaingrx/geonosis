import { TimeZoneProvider } from "@geonosis/ui/components/timezone";
import { parseTimeZone } from "@geonosis/ui/lib/timezone";
import { DateValue } from "@geonosis/ui/value";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("DateValue", () => {
	it("keeps the calendar day in a zone west of UTC", () => {
		render(
			<TimeZoneProvider timeZone={parseTimeZone("America/Los_Angeles")}>
				<DateValue value="2026-04-15" />
			</TimeZoneProvider>,
		);
		expect(screen.getByText("Apr 15, 2026")).toHaveAttribute(
			"dateTime",
			"2026-04-15",
		);
	});

	it("renders NoValue when empty", () => {
		const { container } = render(<DateValue value={null} />);
		expect(container.querySelector("time")).toBeNull();
		expect(container).toHaveTextContent("—");
	});
});
