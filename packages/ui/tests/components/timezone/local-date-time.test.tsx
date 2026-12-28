import {
	LocalDateTime,
	TimeZoneProvider,
} from "@geonosis/ui/components/timezone";
import { parseTimeZone } from "@geonosis/ui/lib/timezone";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

describe("LocalDateTime", () => {
	it("shows the day and the wall-clock time without the seconds", () => {
		render(
			<TimeZoneProvider timeZone={parseTimeZone("Asia/Tokyo")} timeFormat="24h">
				<LocalDateTime date="2026-09-26" time="08:45:00" />
			</TimeZoneProvider>,
		);

		const time = screen.getByText("Sep 26, 2026, 08:45");
		expect(time).toHaveAttribute("datetime", "2026-09-26T08:45:00");
	});

	it("shows the day only without a time", () => {
		render(<LocalDateTime date="2026-09-26" time={null} />);

		expect(screen.getByText("Sep 26, 2026")).toHaveAttribute(
			"datetime",
			"2026-09-26",
		);
	});

	it("keeps a time that a daylight-saving change skips", () => {
		vi.stubEnv("TZ", "Europe/Brussels");
		try {
			render(<LocalDateTime date="2026-03-29" time="02:30" />);

			expect(screen.getByText("Mar 29, 2026, 2:30 AM")).toBeInTheDocument();
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("throws on a malformed time", () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		expect(() =>
			render(<LocalDateTime date="2026-09-26" time="noon" />),
		).toThrow('"noon" is not an HH:MM time.');
	});
});
