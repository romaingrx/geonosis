import { Duration, DurationBetween } from "@geonosis/ui/value";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("<Duration>", () => {
	it("renders <NoValue /> when ms is null", () => {
		render(<Duration ms={null} />);
		expect(screen.getByText("—")).toBeInTheDocument();
	});

	it("renders the formatted duration in a tabular-nums span", () => {
		render(<Duration ms={192_500} data-testid="dur" />);
		const span = screen.getByTestId("dur");
		expect(span).toHaveTextContent("3m 12s");
		expect(span.className).toContain("tabular-nums");
	});

	it("appends caller className alongside tabular-nums", () => {
		render(<Duration ms={1_000} className="text-xs" data-testid="dur" />);
		const span = screen.getByTestId("dur");
		expect(span.className).toContain("tabular-nums");
		expect(span.className).toContain("text-xs");
	});
});

describe("<DurationBetween>", () => {
	it("renders <NoValue /> when startedAt is missing", () => {
		render(
			<DurationBetween startedAt={null} completedAt="2026-04-26T00:00:01Z" />,
		);
		expect(screen.getByText("—")).toBeInTheDocument();
	});

	it("renders <NoValue /> when completedAt is missing", () => {
		render(
			<DurationBetween startedAt="2026-04-26T00:00:00Z" completedAt={null} />,
		);
		expect(screen.getByText("—")).toBeInTheDocument();
	});

	it("renders <NoValue /> when completedAt is before startedAt (clock skew)", () => {
		render(
			<DurationBetween
				startedAt="2026-04-26T00:00:10Z"
				completedAt="2026-04-26T00:00:00Z"
			/>,
		);
		expect(screen.getByText("—")).toBeInTheDocument();
	});

	it("formats the difference between startedAt and completedAt", () => {
		render(
			<DurationBetween
				startedAt="2026-04-26T00:00:00Z"
				completedAt="2026-04-26T00:03:12Z"
				data-testid="dur"
			/>,
		);
		expect(screen.getByTestId("dur")).toHaveTextContent("3m 12s");
	});

	it("treats undefined the same as null for both endpoints", () => {
		render(<DurationBetween startedAt={undefined} completedAt={undefined} />);
		expect(screen.getByText("—")).toBeInTheDocument();
	});
});
