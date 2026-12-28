import {
	ActiveFilters,
	type UiFilterField,
} from "@geonosis/ui/data-table/filters";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { renderWithTooltip } from "./fixtures/render";

type Tuple = readonly [string, string];

const STARTS_AT_FIELD: UiFilterField = {
	key: "starts_at",
	label: "When",
	kind: "dateRange",
	weekSwitcher: true,
};

/** Keeps only the URL tuple, and reads the operator from it as the URL
 *  contract does. */
function UrlHarness({ initial }: { initial: Tuple }) {
	const [value, setValue] = useState<Tuple>(initial);
	const [after, before] = value;
	const operator = after === before ? "is" : "between";
	return (
		<>
			<ActiveFilters
				fields={[STARTS_AT_FIELD]}
				state={[{ kind: "dateRange", key: "starts_at", operator, value }]}
				onChange={([next]) => {
					if (next?.kind !== "dateRange") throw new Error("Expected dateRange");
					setValue(next.value);
				}}
			/>
			<output data-testid="url">{JSON.stringify(value)}</output>
		</>
	);
}

async function openPill(initial: Tuple) {
	const user = userEvent.setup();
	renderWithTooltip(<UrlHarness initial={initial} />);
	await user.click(screen.getByRole("button", { name: "When value" }));
	return user;
}

function expectUrl(value: Tuple) {
	expect(screen.getByTestId("url")).toHaveTextContent(JSON.stringify(value));
}

// The `en` calendar starts the week on Sunday.
describe("WeekSwitcher", () => {
	it("steps to the next and the previous week", async () => {
		const user = await openPill(["2026-11-08", "2026-11-14"]);

		await user.click(screen.getByRole("button", { name: "Next week" }));
		await waitFor(() => expectUrl(["2026-11-15", "2026-11-21"]));

		await user.click(screen.getByRole("button", { name: "Previous week" }));
		await user.click(screen.getByRole("button", { name: "Previous week" }));
		await waitFor(() => expectUrl(["2026-11-01", "2026-11-07"]));
	});

	it("shows the month of the week after a step", async () => {
		const user = await openPill(["2026-10-25", "2026-10-31"]);
		expect(screen.getByRole("grid", { name: "October 2026" })).toBeVisible();

		await user.click(screen.getByRole("button", { name: "Next week" }));

		expect(
			await screen.findByRole("grid", { name: "November 2026" }),
		).toBeVisible();
	});

	it("picks one day, and goes back to the week on a second click", async () => {
		const user = await openPill(["2026-11-01", "2026-11-07"]);
		const wednesday = screen.getByRole("button", {
			name: "Wednesday, November 4, 2026",
		});

		await user.click(wednesday);
		await waitFor(() => expectUrl(["2026-11-04", "2026-11-04"]));
		expect(wednesday).toHaveAttribute("aria-pressed", "true");

		await user.click(wednesday);
		await waitFor(() => expectUrl(["2026-11-01", "2026-11-07"]));
	});
});
