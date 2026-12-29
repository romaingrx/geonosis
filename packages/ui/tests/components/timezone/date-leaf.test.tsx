import { DateLeaf, TimeZoneProvider } from "@geonosis/ui/components/timezone";
import { parseTimeZone } from "@geonosis/ui/lib/timezone";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("DateLeaf", () => {
	it("keeps a calendar day in a zone west of UTC", () => {
		const { container } = render(
			<TimeZoneProvider timeZone={parseTimeZone("America/Los_Angeles")}>
				<DateLeaf day="2026-05-04" locale="en-US" />
			</TimeZoneProvider>,
		);

		const leaf = container.querySelector("time");
		expect(leaf).toHaveAttribute("dateTime", "2026-05-04");
		expect(leaf).toHaveTextContent("May4");
	});
});
