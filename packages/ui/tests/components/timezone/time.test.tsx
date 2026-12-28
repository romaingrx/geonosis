import { FixedNow, Time } from "@geonosis/ui/components/timezone";
import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

function timeTexts(): (string | null)[] {
	return Array.from(
		document.querySelectorAll("time"),
		(time) => time.textContent,
	);
}

describe("<Time> relative", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("gives the date and the time of a compact event older than a day", () => {
		render(
			<FixedNow now={new Date("2026-10-15T12:00:00Z")}>
				<Time date="2026-10-15T09:00:00Z" format="compact" tooltip={false} />
				<Time date="2026-10-13T09:00:00Z" format="compact" tooltip={false} />
			</FixedNow>,
		);

		const [recent, old] = timeTexts();
		expect(recent).toBe("3 hr. ago");
		expect(old).toMatch(/Oct 13, 2026, \d/);
	});

	it("counts from the instant of FixedNow", () => {
		render(
			<FixedNow now={new Date("2026-10-15T12:00:00Z")}>
				<Time date="2026-10-15T09:00:00Z" tooltip={false} />
			</FixedNow>,
		);

		expect(timeTexts()).toEqual(["3 hours ago"]);
	});

	it("moves on with the one clock that all instances share", () => {
		vi.useFakeTimers({ now: new Date("2026-10-15T12:00:20Z") });
		render(
			<>
				<Time date="2026-10-15T12:00:00Z" tooltip={false} />
				<Time date="2026-10-15T11:00:00Z" tooltip={false} />
			</>,
		);
		expect(timeTexts()).toEqual(["just now", "1 hour ago"]);
		expect(vi.getTimerCount()).toBe(1);

		act(() => {
			vi.advanceTimersByTime(60_000);
		});

		expect(timeTexts()).toEqual(["1 minute ago", "1 hour ago"]);
	});
});
