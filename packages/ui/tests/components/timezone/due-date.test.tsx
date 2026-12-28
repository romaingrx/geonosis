import { activateLocale } from "@geonosis/i18n/activate";
import {
	DueDate,
	FixedNow,
	TimeZoneProvider,
} from "@geonosis/ui/components/timezone";
import { parseTimeZone } from "@geonosis/ui/lib/timezone";
import { act, render } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";

const NOW = new Date("2026-10-15T12:00:00Z");
const YESTERDAY = "2026-10-14T12:00:00Z";
const TOMORROW = "2026-10-16T12:00:00Z";

function dueDate(date: string, done = false) {
	const { container } = render(
		<TimeZoneProvider timeZone={parseTimeZone("UTC")}>
			<FixedNow now={NOW}>
				<DueDate date={date} done={done} />
			</FixedNow>
		</TimeZoneProvider>,
	);
	const element = container.querySelector("[data-slot='due-date']");
	if (!element) throw new Error("DueDate rendered no element.");
	return element;
}

describe("<DueDate>", () => {
	it.each([
		[YESTERDAY, "danger"],
		["2026-10-15T08:00:00Z", "danger"],
		["2026-10-15T23:00:00Z", "neutral"],
		[TOMORROW, "neutral"],
		["2026-10-22T12:00:00Z", "neutral"],
	] as const)("gives an open item due %s the %s tone", (date, tone) => {
		expect(dueDate(date)).toHaveAttribute("data-tone", tone);
	});

	it("gives a closed item no tone", () => {
		expect(dueDate(YESTERDAY, true)).toHaveAttribute("data-tone", "neutral");
	});

	it("names the calendar day, with the clock time on request or once it passed today", () => {
		const { container } = render(
			<TimeZoneProvider timeZone={parseTimeZone("UTC")} timeFormat="24h">
				<FixedNow now={NOW}>
					<DueDate date="2026-10-16T09:00:00Z" />
					<DueDate date="2026-10-16T09:00:00Z" showTime />
					<DueDate date="2026-10-30T09:00:00Z" />
					<DueDate date="2026-10-15T08:00:00Z" />
					<DueDate date="2026-10-15T18:00:00Z" />
				</FixedNow>
			</TimeZoneProvider>,
		);

		expect(
			[...container.querySelectorAll("[data-slot='due-date']")].map(
				(element) => element.textContent,
			),
		).toEqual([
			"tomorrow",
			"tomorrow, 09:00",
			"Oct 30, 2026",
			"today, 08:00",
			"today",
		]);
	});

	it("writes the day and the clock time in the order of the language", async () => {
		await activateLocale("fr");
		onTestFinished(() => activateLocale("en"));
		const { container } = render(
			<TimeZoneProvider timeZone={parseTimeZone("UTC")} timeFormat="24h">
				<FixedNow now={NOW}>
					<DueDate date="2026-10-16T09:00:00Z" showTime />
				</FixedNow>
			</TimeZoneProvider>,
		);

		expect(container.querySelector("[data-slot='due-date']")).toHaveTextContent(
			"demain à 9:00",
		);
	});

	it("moves the day and the tone on together at midnight", () => {
		vi.useFakeTimers({ now: new Date("2026-10-15T23:59:30Z") });
		try {
			const { container } = render(
				<TimeZoneProvider timeZone={parseTimeZone("UTC")}>
					<DueDate date={TOMORROW} />
				</TimeZoneProvider>,
			);
			const element = container.querySelector("[data-slot='due-date']");
			expect(element).toHaveTextContent("tomorrow");
			expect(element).toHaveAttribute("data-tone", "neutral");

			act(() => {
				vi.advanceTimersByTime(60_000);
			});

			expect(element).toHaveTextContent("today");
			expect(element).toHaveAttribute("data-tone", "neutral");
		} finally {
			vi.useRealTimers();
		}
	});
});
