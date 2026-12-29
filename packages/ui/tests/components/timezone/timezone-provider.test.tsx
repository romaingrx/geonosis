import { TimeZoneProvider, Time } from "@geonosis/ui/components/timezone";
import { parseTimeZone, type TimeZone } from "@geonosis/ui/lib/timezone";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

function expectTimeText(value: string) {
	const time = document.querySelector("time");
	expect(time).not.toBeNull();
	expect(time?.textContent).toBe(value);
}

describe("TimeZoneProvider", () => {
	it("uses the provider timezone as the default Time display timezone", () => {
		const timeZone = parseTimeZone("Europe/Zurich");
		expect(timeZone).not.toBeNull();

		render(
			<TimeZoneProvider timeZone={timeZone}>
				<Time
					date="2026-06-06T12:30:00Z"
					format="absolute"
					showTime
					tooltip={false}
					locale="en-US"
				/>
			</TimeZoneProvider>,
		);

		expectTimeText("Jun 6, 2026, 2:30 PM");
	});

	it("uses the provider time format as the default Time display format", () => {
		render(
			<TimeZoneProvider timeZone={parseTimeZone("UTC")} timeFormat="24h">
				<Time
					date="2026-06-06T12:30:00Z"
					format="absolute"
					showTime
					tooltip={false}
					locale="en-US"
				/>
			</TimeZoneProvider>,
		);

		expectTimeText("Jun 6, 2026, 12:30");
	});

	it("falls back instead of crashing when the provider receives an invalid persisted timezone", () => {
		const invalidPersistedTimeZone = "Mars/Base" as TimeZone;

		expect(() => {
			render(
				<TimeZoneProvider timeZone={invalidPersistedTimeZone}>
					<Time
						date="2026-06-06T12:30:00Z"
						format="absolute"
						showTime
						tooltip={false}
						locale="en-US"
					/>
				</TimeZoneProvider>,
			);
		}).not.toThrow();

		const time = document.querySelector("time");
		expect(time).not.toBeNull();
		expect(time?.textContent).toContain("Jun 6, 2026");
	});
});
