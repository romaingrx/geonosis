/**
 * Close-on-select policy tests for `<DataTableFilter>`. These pin the
 * apply/commit split: panels that snap closed
 * on a single click vs. panels that stay open until the user dismisses.
 *
 * The runs-filters integration test already exercises the URL → server
 * round-trip; here we just verify the popover dismiss behavior.
 */

import { ComboboxListItem } from "@geonosis/ui/components/combobox";
import {
	DataTableFilter,
	type FilterState,
	MissingFilterFieldError,
	type UiFilterField,
	ActiveFilters,
} from "@geonosis/ui/data-table/filters";
import { overlayStack } from "@geonosis/ui/overlay-layer";
import { setupViewport } from "@geonosis/ui/testing/viewport";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithTooltip } from "./fixtures/render";

const STATUS_FIELD: UiFilterField = {
	key: "status",
	label: "Status",
	kind: "multiOption",
	options: [
		{ value: "pending", label: "Pending" },
		{ value: "completed", label: "Completed" },
	],
};

const TAGS_FIELD: UiFilterField = {
	key: "tags",
	label: "Tags",
	kind: "multiOption",
	options: [
		{ value: "alpha", label: "Alpha" },
		{ value: "beta", label: "Beta" },
		{ value: "gamma", label: "Gamma" },
	],
};

const NOTES_FIELD: UiFilterField = {
	key: "notes",
	label: "Notes",
	kind: "text",
};

const SCORE_FIELD: UiFilterField = {
	key: "score",
	label: "Score",
	kind: "number",
};

const CREATED_AT_FIELD: UiFilterField = {
	key: "created_at",
	label: "Created",
	kind: "dateRange",
};

const Score_FIELD: UiFilterField = {
	key: "custom.score",
	label: "Score",
	kind: "range",
};

const AMOUNT_FIELD: UiFilterField = {
	key: "amount",
	label: "Amount",
	kind: "range",
	unit: "euro",
	decimals: 2,
};

const POINTS_FIELD = {
	key: "points",
	label: "Points",
	kind: "range",
} as const satisfies UiFilterField;

const MIN_FIVE: FilterState = {
	kind: "range",
	key: "points",
	operator: "between",
	value: { min: 5, max: null },
};

const URGENT_FIELD: UiFilterField = {
	key: "flags.urgent",
	label: "Urgent",
	kind: "boolean",
};

const NO_FILTERS: ReadonlyArray<FilterState> = [];

function Harness({
	fields,
	initialOpen = false,
	initialState = NO_FILTERS,
}: {
	fields: ReadonlyArray<UiFilterField>;
	initialOpen?: boolean;
	initialState?: ReadonlyArray<FilterState>;
}) {
	const [state, setState] = useState(initialState);
	const [open, setOpen] = useState(initialOpen);
	return (
		<>
			<DataTableFilter
				fields={fields}
				state={state}
				onChange={setState}
				open={open}
				onOpenChange={setOpen}
				clearAll={(value) => (
					<ComboboxListItem value={value} onClick={() => setState([])}>
						Clear all
					</ComboboxListItem>
				)}
			/>
			<output data-testid="state">{JSON.stringify(state)}</output>
		</>
	);
}

function focusedElement() {
	const element = document.activeElement;
	return element as HTMLElement | null;
}

/** An open menu loses a key that comes before it focuses an item. */
function waitForMenuFocus() {
	return waitFor(() =>
		expect(document.activeElement).toHaveAttribute("role", "menuitemradio"),
	);
}

function waitForHighlight(name: string) {
	return waitFor(() =>
		expect(screen.getByRole("option", { name })).toHaveAttribute(
			"data-highlighted",
		),
	);
}

async function openFieldPicker(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: "Filter" }));
	// The popover focuses its search a frame later, and would take the focus
	// back from a value panel that opens before that.
	await waitFor(() =>
		expect(screen.getByRole("dialog", { name: "Filter" })).toContainElement(
			focusedElement(),
		),
	);
}

function valuePanel() {
	const node = document.querySelector("[data-slot=data-table-filter-sub]");
	return node as HTMLElement | null;
}

async function findValuePanel() {
	return waitFor(() => {
		const panel = valuePanel();
		if (!panel) throw new Error("Expected the value panel to be open");
		return panel;
	});
}

describe("DataTableFilter — controlled picker", () => {
	it("shows the picker when the owner opens it, with no click", async () => {
		renderWithTooltip(<Harness fields={[STATUS_FIELD]} initialOpen />);
		expect(
			await screen.findByRole("option", { name: /Status/i }),
		).toBeInTheDocument();
	});

	it("shows the clear-all slot only while a filter is active", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<Harness
				fields={[STATUS_FIELD]}
				initialOpen
				initialState={[
					{
						key: "status",
						operator: "isAnyOf",
						value: ["pending"],
						kind: "multiOption",
					},
				]}
			/>,
		);
		await user.click(await screen.findByRole("option", { name: "Clear all" }));
		expect(screen.getByTestId("state")).toHaveTextContent("[]");
		expect(
			screen.queryByRole("option", { name: "Clear all" }),
		).not.toBeInTheDocument();
	});

	it.each(["e", "er", "t"])(
		"keeps the authored order after a search for %s",
		async (search) => {
			const user = userEvent.setup();
			const fields = [
				STATUS_FIELD,
				TAGS_FIELD,
				NOTES_FIELD,
				SCORE_FIELD,
				CREATED_AT_FIELD,
			];
			renderWithTooltip(
				<Harness
					fields={fields}
					initialOpen
					initialState={[
						{
							key: "status",
							operator: "isAnyOf",
							value: ["pending"],
							kind: "multiOption",
						},
					]}
				/>,
			);
			const input = await screen.findByPlaceholderText("Filter…");
			await user.type(input, search);
			await user.clear(input);

			expect(
				screen.getAllByRole("option").map((option) => option.textContent),
			).toEqual([...fields.map((field) => field.label), "Clear all"]);
		},
	);

	it("opens the value panel when the pointer rests on a field", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[STATUS_FIELD, TAGS_FIELD]} />);
		await openFieldPicker(user);

		await user.hover(await screen.findByRole("option", { name: /Tags/i }));

		expect(
			await within(await findValuePanel()).findByRole("option", {
				name: /Alpha/i,
			}),
		).toBeInTheDocument();
	});

	it("closes the field list and the value panel on a press outside", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[TAGS_FIELD]} />);
		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Tags/i }));
		await findValuePanel();

		await user.click(screen.getByTestId("state"));

		await waitFor(() => expect(valuePanel()).toBeNull());
		expect(screen.queryByRole("option", { name: /Tags/i })).toBeNull();
	});

	it("opens the value panel on hover after a search moved the field", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[STATUS_FIELD, TAGS_FIELD]} />);
		await openFieldPicker(user);

		await user.type(await screen.findByPlaceholderText("Filter…"), "tag");
		await user.hover(await screen.findByRole("option", { name: /Tags/i }));

		expect(
			await within(await findValuePanel()).findByRole("option", {
				name: /Alpha/i,
			}),
		).toBeInTheDocument();
	});

	it("opens the panel of the first match on Enter after a search", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[TAGS_FIELD, STATUS_FIELD]} />);
		await openFieldPicker(user);

		await user.type(await screen.findByPlaceholderText("Filter…"), "stat");
		await user.keyboard("{Enter}");

		expect(
			await within(await findValuePanel()).findByRole("option", {
				name: /Pending/i,
			}),
		).toBeInTheDocument();
	});

	it("reaches the clear-all row with the arrow keys", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<Harness
				fields={[STATUS_FIELD]}
				initialOpen
				initialState={[
					{
						key: "status",
						operator: "isAnyOf",
						value: ["pending"],
						kind: "multiOption",
					},
				]}
			/>,
		);
		await screen.findByRole("option", { name: "Clear all" });
		// The focus moves to the search after a frame.
		await waitFor(() =>
			expect(screen.getByPlaceholderText("Filter…")).toHaveFocus(),
		);

		await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

		expect(screen.getByTestId("state")).toHaveTextContent("[]");
	});

	it("closes the value panel on Escape, then the field list", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[TAGS_FIELD]} />);
		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Tags/i }));
		await findValuePanel();

		await user.keyboard("{Escape}");
		await waitFor(() => expect(valuePanel()).toBeNull());
		expect(screen.getByPlaceholderText("Filter…")).toHaveFocus();

		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(screen.queryByPlaceholderText("Filter…")).toBeNull(),
		);
	});

	it("keeps the field list as the top layer under a hovered value panel", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[TAGS_FIELD]} />);
		await openFieldPicker(user);
		await user.hover(await screen.findByRole("option", { name: /Tags/i }));
		const panel = await findValuePanel();

		expect(overlayStack.getState().layers).toEqual([
			expect.objectContaining({ kind: "popover" }),
		]);

		await user.click(
			await within(panel).findByRole("option", { name: /Alpha/i }),
		);
		expect(screen.getByTestId("state")).toHaveTextContent('"value":["alpha"]');
		expect(valuePanel()).not.toBeNull();

		await user.keyboard("{Escape}");
		await waitFor(() => expect(valuePanel()).toBeNull());
		expect(screen.getByPlaceholderText("Filter…")).toBeInTheDocument();

		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(screen.queryByPlaceholderText("Filter…")).toBeNull(),
		);
		expect(overlayStack.getState().layers).toEqual([]);
	});

	it("keeps the value panel open on a second press on its field", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[TAGS_FIELD]} />);
		await openFieldPicker(user);
		const row = await screen.findByRole("option", { name: /Tags/i });
		await user.click(row);
		await findValuePanel();

		await user.click(row);

		expect(valuePanel()).not.toBeNull();
	});

	it("starts each value panel with an empty search", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[STATUS_FIELD, TAGS_FIELD]} />);
		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Status/i }));
		await user.type(
			within(await findValuePanel()).getByRole("combobox"),
			"pen",
		);

		await user.click(screen.getByRole("option", { name: /Tags/i }));

		await waitFor(() =>
			expect(
				within(valuePanel() ?? document.body).getByRole("option", {
					name: /Alpha/i,
				}),
			).toBeInTheDocument(),
		);
		expect(within(await findValuePanel()).getByRole("combobox")).toHaveValue(
			"",
		);
	});
});

describe("DataTableFilter on a phone", () => {
	setupViewport({ initial: "mobile" });

	it("opens the values of a field in a sheet on top of the field list", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[STATUS_FIELD, TAGS_FIELD]} />);
		await openFieldPicker(user);
		const fields = await screen.findByRole("dialog", { name: "Filter" });

		await user.click(within(fields).getByRole("option", { name: /Tags/i }));

		const values = await screen.findByRole("dialog", { name: "Tags" });
		await user.click(within(values).getByRole("option", { name: /Alpha/i }));
		expect(screen.getByTestId("state")).toHaveTextContent("alpha");
	});

	it("focuses no text field, so the keyboard stays closed", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[STATUS_FIELD, TAGS_FIELD]} />);
		await openFieldPicker(user);
		const fields = await screen.findByRole("dialog", { name: "Filter" });
		await user.click(within(fields).getByRole("option", { name: /Tags/i }));
		await screen.findByRole("dialog", { name: "Tags" });

		expect(document.activeElement).not.toBeInstanceOf(HTMLInputElement);
		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(screen.queryByRole("dialog", { name: "Tags" })).toBeNull(),
		);
		expect(document.activeElement).not.toBeInstanceOf(HTMLInputElement);
	});

	it("closes the value sheet on Escape and keeps the field list", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[STATUS_FIELD, TAGS_FIELD]} />);
		await openFieldPicker(user);
		const fields = await screen.findByRole("dialog", { name: "Filter" });
		await user.click(within(fields).getByRole("option", { name: /Tags/i }));
		await screen.findByRole("dialog", { name: "Tags" });

		await user.keyboard("{Escape}");

		await waitFor(() =>
			expect(screen.queryByRole("dialog", { name: "Tags" })).toBeNull(),
		);
		expect(screen.getByRole("dialog", { name: "Filter" })).toBeVisible();
	});
});

describe("DataTableFilter — close-on-select policy", () => {
	it("multiOption stays open after a click (commit semantics)", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[TAGS_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Tags/i }));

		// Click first tag — popover stays open
		await user.click(await screen.findByRole("option", { name: /Alpha/i }));
		expect(valuePanel()).not.toBeNull();
		expect(screen.getByTestId("state")).toHaveTextContent('"value":["alpha"]');

		// Click second tag — still open, both selected
		await user.click(await screen.findByRole("option", { name: /Beta/i }));
		expect(valuePanel()).not.toBeNull();
		expect(screen.getByTestId("state")).toHaveTextContent(
			'"value":["alpha","beta"]',
		);
	});

	it("multiOption stays open when the last option is taken out", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[TAGS_FIELD]} />);
		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Tags/i }));
		await user.click(await screen.findByRole("option", { name: /Alpha/i }));

		await user.click(screen.getByRole("option", { name: /Alpha/i }));

		expect(screen.getByTestId("state")).toHaveTextContent("[]");
		expect(valuePanel()).not.toBeNull();
		await user.click(screen.getByRole("option", { name: /Beta/i }));
		expect(screen.getByTestId("state")).toHaveTextContent('"value":["beta"]');
	});

	it("text snaps closed when Enter is pressed (apply semantics)", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[NOTES_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Notes/i }));

		const input = await screen.findByPlaceholderText(/Filter notes/i);
		await user.type(input, "hello{Enter}");

		expect(valuePanel()).toBeNull();
		expect(screen.getByTestId("state")).toHaveTextContent('"value":"hello"');
	});

	it("number preserves zero as a valid filter value (regression: 0 ≠ empty)", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[SCORE_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Score/i }));

		const input = await screen.findByRole("textbox", { name: "Score" });
		await user.type(input, "0{Enter}");

		expect(valuePanel()).toBeNull();
		expect(screen.getByTestId("state")).toHaveTextContent('"value":0');
	});

	it('number tolerates `,`-decimal locales (regression: parseFloat("0,5") would silently zero)', async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[SCORE_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Score/i }));

		const input = await screen.findByRole("textbox", { name: "Score" });
		await user.type(input, "0,5{Enter}");

		expect(screen.getByTestId("state")).toHaveTextContent('"value":0.5');
	});

	it("range commits both bounds on Enter and renders combined label", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[Score_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Score/i }));

		const minInput = await screen.findByLabelText(/Min/i);
		const maxInput = await screen.findByLabelText(/Max/i);
		await user.type(minInput, "0.5");
		await user.type(maxInput, "0.9{Enter}");

		expect(screen.getByTestId("state")).toHaveTextContent(
			'"value":{"min":0.5,"max":0.9}',
		);
	});

	it("range commits open-ended bound when only one input is set", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[Score_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Score/i }));

		const minInput = await screen.findByLabelText(/Min/i);
		await user.type(minInput, "0.5{Enter}");

		expect(screen.getByTestId("state")).toHaveTextContent(
			'"value":{"min":0.5,"max":null}',
		);
	});

	it("range reads amounts with group separators", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[AMOUNT_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Amount/i }));
		await user.type(await screen.findByLabelText(/Min/i), "10 000");
		await user.type(screen.getByLabelText(/Max/i), "12.345,67{Enter}");

		expect(screen.getByTestId("state")).toHaveTextContent(
			'"value":{"min":10000,"max":12345.67}',
		);
	});

	it("range refuses an ambiguous amount and stays open", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[AMOUNT_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Amount/i }));
		const minInput = await screen.findByLabelText(/Min/i);
		await user.type(minInput, "1.234{Enter}");

		expect(minInput).toBeInvalid();
		expect(screen.getByTestId("state")).toHaveTextContent("[]");

		await user.type(minInput, ",50{Enter}");
		expect(screen.getByTestId("state")).toHaveTextContent('"min":1234.5');
	});

	it("number refuses text that is not a number", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[SCORE_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Score/i }));
		const input = await screen.findByRole("textbox", { name: "Score" });
		await user.type(input, "12abc{Enter}");

		expect(input).toHaveAttribute("aria-invalid", "true");
		expect(screen.getByTestId("state")).toHaveTextContent("[]");
	});

	it("range surfaces a min > max inversion as aria-invalid + inline alert (no commit-block)", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[Score_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Score/i }));

		const minInput = await screen.findByLabelText(/Min/i);
		const maxInput = await screen.findByLabelText(/Max/i);
		// Type the min last so the alert renders while focus is on max
		// (then type something into both before assertions).
		await user.type(maxInput, "0.3");
		await user.type(minInput, "0.9");

		expect(await screen.findByRole("alert")).toHaveTextContent(/Min must be/i);
		expect(minInput).toHaveAttribute("aria-invalid", "true");
		expect(maxInput).toHaveAttribute("aria-invalid", "true");
	});

	it("boolean snaps closed after a single click (apply semantics)", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[URGENT_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Urgent/i }));
		await user.click(await screen.findByRole("option", { name: /Yes/i }));

		expect(valuePanel()).toBeNull();
		expect(screen.getByTestId("state")).toHaveTextContent('"value":true');
	});

	it("boolean writes false on the second option (no/yes both reachable)", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[URGENT_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Urgent/i }));
		await user.click(await screen.findByRole("option", { name: /No/i }));

		expect(screen.getByTestId("state")).toHaveTextContent('"value":false');
	});

	it("boolean picks the highlighted row on Enter, and marks the current value", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[URGENT_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Urgent/i }));
		await waitFor(() =>
			expect(screen.getByRole("combobox", { name: "Urgent" })).toHaveFocus(),
		);
		await user.keyboard("{ArrowDown}");
		await waitForHighlight("Yes");
		await user.keyboard("{ArrowDown}");
		await waitForHighlight("No");
		await user.keyboard("{Enter}");

		expect(valuePanel()).toBeNull();
		expect(screen.getByTestId("state")).toHaveTextContent('"value":false');

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Urgent/i }));
		expect(
			within(await findValuePanel()).getByRole("option", { selected: true }),
		).toHaveTextContent("No");
	});

	it("boolean goes back to the field list on ArrowLeft", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[URGENT_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Urgent/i }));
		await waitFor(() =>
			expect(screen.getByRole("combobox", { name: "Urgent" })).toHaveFocus(),
		);
		await user.keyboard("{ArrowLeft}");

		expect(valuePanel()).toBeNull();
		expect(screen.getByRole("option", { name: /Urgent/i })).toBeInTheDocument();
	});

	it("dateRange operator chip stays open on empty value (regression: chip click must not commit/close)", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[CREATED_AT_FIELD]} />);

		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: /Created/i }));

		// Click the "before" operator chip with no date selected. The
		// panel must stay open (no value to commit) and no FilterState
		// entry should be written — switching modes shouldn't create a
		// phantom filter.
		await user.click(await screen.findByRole("button", { name: "before" }));
		expect(valuePanel()).not.toBeNull();
		expect(screen.getByTestId("state")).toHaveTextContent("[]");

		// Switching again — still empty, still open.
		await user.click(await screen.findByRole("button", { name: "after" }));
		expect(valuePanel()).not.toBeNull();
		expect(screen.getByTestId("state")).toHaveTextContent("[]");
	});
});

/** Rests the pointer for longer than the hover delay of a field. */
async function restOn(user: ReturnType<typeof userEvent.setup>, name: string) {
	await user.hover(screen.getByRole("option", { name }));
	await new Promise((resolve) => {
		setTimeout(resolve, 400);
	});
}

describe("DataTableFilter — the pointer over another field", () => {
	it.each([
		{ field: NOTES_FIELD, input: "Filter notes…", text: "one", state: [] },
		{ field: SCORE_FIELD, input: "exact value", text: "5", state: [] },
		{
			field: POINTS_FIELD,
			input: "no lower bound",
			text: "",
			state: [MIN_FIVE],
		},
	])(
		'keeps the panel and the text "$text" of a $field.kind field',
		async ({ field, input, text, state }) => {
			const user = userEvent.setup();
			renderWithTooltip(
				<Harness fields={[field, TAGS_FIELD]} initialState={state} />,
			);
			await openFieldPicker(user);
			await user.click(
				await screen.findByRole("option", { name: field.label }),
			);
			const box = await screen.findByPlaceholderText(input);
			await user.clear(box);
			if (text !== "") await user.type(box, text);

			await restOn(user, "Tags");

			expect(box).toHaveFocus();
			expect(box).toHaveValue(text);
			expect(screen.getByTestId("state")).toHaveTextContent(
				JSON.stringify(state),
			);
		},
	);

	it("moves on from a field whose applied value is unchanged", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<Harness fields={[POINTS_FIELD, TAGS_FIELD]} initialState={[MIN_FIVE]} />,
		);
		await openFieldPicker(user);
		await restOn(user, "Points");
		await waitFor(() => expect(screen.getByLabelText("Minimum")).toHaveFocus());

		await restOn(user, "Tags");

		expect(
			await screen.findByPlaceholderText("Filter tags…"),
		).toBeInTheDocument();
		expect(screen.getByTestId("state")).toHaveTextContent('"min":5');
	});

	it("moves on from an option field that opened with a search", async () => {
		const user = userEvent.setup();
		const searched = { ...TAGS_FIELD, searchValue: "al", onSearchChange() {} };
		renderWithTooltip(<Harness fields={[searched, NOTES_FIELD]} />);
		await openFieldPicker(user);
		await restOn(user, "Tags");
		expect(await screen.findByPlaceholderText("Filter tags…")).toHaveValue(
			"al",
		);

		await restOn(user, "Notes");

		expect(
			await screen.findByPlaceholderText("Filter notes…"),
		).toBeInTheDocument();
	});

	it("keeps the panel and the text of a number that nobody can read", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[SCORE_FIELD, TAGS_FIELD]} />);
		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: "Score" }));
		const box = await screen.findByPlaceholderText("exact value");
		await user.type(box, "12abc");

		await restOn(user, "Tags");

		expect(box).toHaveValue("12abc");
		expect(box).toBeInTheDocument();
	});

	it("moves on by hover again after typed text was applied", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<Harness fields={[NOTES_FIELD, SCORE_FIELD, TAGS_FIELD]} />,
		);
		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: "Notes" }));
		await user.type(
			await screen.findByPlaceholderText("Filter notes…"),
			"one{Enter}",
		);

		await openFieldPicker(user);
		await restOn(user, "Score");
		await waitFor(() =>
			expect(screen.getByPlaceholderText("exact value")).toHaveFocus(),
		);
		await restOn(user, "Tags");

		expect(
			await screen.findByPlaceholderText("Filter tags…"),
		).toBeInTheDocument();
	});

	it("applies both bounds when a press opens another field", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[POINTS_FIELD, NOTES_FIELD]} />);
		await openFieldPicker(user);
		await user.click(await screen.findByRole("option", { name: "Points" }));
		await user.type(await screen.findByLabelText("Minimum"), "2");
		await user.type(screen.getByLabelText("Maximum"), "9");

		await user.click(screen.getByRole("option", { name: "Notes" }));

		expect(
			await screen.findByPlaceholderText("Filter notes…"),
		).toBeInTheDocument();
		expect(screen.getByTestId("state")).toHaveTextContent(
			'"value":{"min":2,"max":9}',
		);
	});
});

describe("ActiveFilters — Clear in the panel of a value", () => {
	it.each([
		{
			field: { kind: "text", key: "title", label: "Title" },
			entry: {
				kind: "text",
				key: "title",
				operator: "contains",
				value: "one",
			},
			input: "Filter title…",
			clear: "Clear title",
		},
		{
			field: { kind: "number", key: "points", label: "Points" },
			entry: { kind: "number", key: "points", operator: "equals", value: 1 },
			input: "exact value",
			clear: "Clear",
		},
		{
			field: { kind: "range", key: "weight", label: "Weight" },
			entry: {
				kind: "range",
				key: "weight",
				operator: "between",
				value: { min: 1, max: null },
			},
			input: "no lower bound",
			clear: "Clear",
		},
	] satisfies {
		field: UiFilterField;
		entry: FilterState;
		input: string;
		clear: string;
	}[])(
		"removes a $field.kind filter whose draft changed",
		async ({ field, entry, input, clear }) => {
			const user = userEvent.setup();
			const onChange = vi.fn();
			renderWithTooltip(
				<ActiveFilters fields={[field]} state={[entry]} onChange={onChange} />,
			);
			await user.click(
				screen.getByRole("button", { name: `${field.label} value` }),
			);
			await user.type(await screen.findByPlaceholderText(input), "2");

			await user.click(screen.getByRole("button", { name: clear }));

			expect(onChange.mock.lastCall).toEqual([[]]);
			expect(onChange).toHaveBeenCalledOnce();
		},
	);
});

function RangeHarness({ initial }: { initial: FilterState }) {
	const [state, setState] = useState<ReadonlyArray<FilterState>>([initial]);
	return (
		<>
			<ActiveFilters
				fields={[NOTES_FIELD, POINTS_FIELD]}
				state={state}
				onChange={setState}
			/>
			<output data-testid="state">{JSON.stringify(state)}</output>
		</>
	);
}

describe("ActiveFilters — a range with a changed draft", () => {
	const NOTES_ONLY: FilterState = {
		kind: "text",
		key: "notes",
		operator: "contains",
		value: "one",
	};

	it("stays open between its two inputs, and applies both on Enter", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<RangeHarness initial={MIN_FIVE} />);
		await user.click(screen.getByRole("button", { name: "Points value" }));
		await user.clear(await screen.findByLabelText("Minimum"));

		await user.click(screen.getByLabelText("Maximum"));
		await user.keyboard("9{Enter}");

		expect(screen.getByTestId("state")).toHaveTextContent(
			'"value":{"min":null,"max":9}',
		);
	});

	it("takes both bounds when a pill switches to a range", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<RangeHarness initial={NOTES_ONLY} />);
		await user.click(screen.getByRole("button", { name: "Notes field" }));
		await user.click(await screen.findByRole("option", { name: "Points" }));
		await user.type(await screen.findByLabelText("Minimum"), "2");

		await user.click(screen.getByLabelText("Maximum"));
		await user.keyboard("9{Enter}");

		expect(screen.getByTestId("state")).toHaveTextContent(
			'"value":{"min":2,"max":9}',
		);
	});

	it("stays open on a press beside its inputs", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<RangeHarness initial={NOTES_ONLY} />);
		await user.click(screen.getByRole("button", { name: "Notes field" }));
		await user.click(await screen.findByRole("option", { name: "Points" }));
		await user.type(await screen.findByLabelText("Minimum"), "2");

		await user.click(screen.getByText("≤"));

		expect(screen.getByLabelText("Minimum")).toHaveFocus();
		expect(screen.getByTestId("state")).toHaveTextContent('"key":"notes"');
	});

	it("applies the draft when the focus leaves the panel", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<RangeHarness initial={MIN_FIVE} />);
		await user.click(screen.getByRole("button", { name: "Points value" }));
		await user.type(await screen.findByLabelText("Maximum"), "9");

		await user.click(document.body);

		expect(screen.getByTestId("state")).toHaveTextContent(
			'"value":{"min":5,"max":9}',
		);
	});
});

describe("ActiveFilters — missing field", () => {
	it("throws for an active filter with no field", () => {
		expect(() =>
			renderWithTooltip(
				<ActiveFilters
					fields={[CREATED_AT_FIELD]}
					state={[
						{
							kind: "multiOption",
							key: "status",
							operator: "isAnyOf",
							value: ["open"],
						},
					]}
					onChange={() => {}}
				/>,
			),
		).toThrow(MissingFilterFieldError);
	});
});

function PillHarness({ entry }: { entry: FilterState }) {
	const [state, setState] = useState<ReadonlyArray<FilterState>>([entry]);
	return (
		<>
			<ActiveFilters
				fields={[CREATED_AT_FIELD]}
				state={state}
				onChange={setState}
			/>
			<output data-testid="state">{JSON.stringify(state)}</output>
		</>
	);
}

describe("ActiveFilters — dateRange pill rendering", () => {
	it("picks an operator from the keyboard in the operator menu", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<PillHarness
				entry={{
					kind: "dateRange",
					key: "created_at",
					operator: "is",
					value: ["2026-04-15", "2026-04-15"],
				}}
			/>,
		);
		const trigger = screen.getByRole("button", { name: "Created operator" });
		expect(trigger).toHaveAttribute("aria-haspopup", "menu");
		trigger.focus();
		await user.keyboard("{Enter}");

		expect(
			await screen.findByRole("menuitemradio", { name: "is", checked: true }),
		).toBeInTheDocument();
		const before = screen.getByRole("menuitemradio", { name: "before" });
		await waitForMenuFocus();
		await user.keyboard("{ArrowDown}");
		await waitFor(() => expect(before).toHaveFocus());
		await user.keyboard("{Enter}");

		await waitFor(() =>
			expect(screen.queryByRole("menu")).not.toBeInTheDocument(),
		);
		expect(screen.getByTestId("state")).toHaveTextContent(
			'"operator":"before"',
		);
		expect(trigger).toHaveFocus();
	});

	it("closes the operator menu on Escape and keeps the operator", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<PillHarness
				entry={{
					kind: "dateRange",
					key: "created_at",
					operator: "after",
					value: ["2026-04-15", ""],
				}}
			/>,
		);
		await user.click(screen.getByRole("button", { name: "Created operator" }));
		await screen.findByRole("menu");
		await user.keyboard("{Escape}");

		await waitFor(() =>
			expect(screen.queryByRole("menu")).not.toBeInTheDocument(),
		);
		expect(screen.getByTestId("state")).toHaveTextContent('"operator":"after"');
	});

	describe("on a phone", () => {
		setupViewport({ initial: "mobile" });

		it("picks an operator in a sheet, which then closes", async () => {
			const user = userEvent.setup();
			renderWithTooltip(
				<PillHarness
					entry={{
						kind: "dateRange",
						key: "created_at",
						operator: "is",
						value: ["2026-04-15", "2026-04-15"],
					}}
				/>,
			);
			await user.click(
				screen.getByRole("button", { name: "Created operator" }),
			);
			const sheet = await screen.findByRole("dialog", { name: "Created" });

			expect(screen.queryByRole("menu")).toBeNull();
			expect(within(sheet).getByRole("button", { name: "is" })).toHaveAttribute(
				"aria-pressed",
				"true",
			);
			await user.click(within(sheet).getByRole("button", { name: "before" }));

			await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
			expect(screen.getByTestId("state")).toHaveTextContent(
				'"operator":"before"',
			);
		});
	});

	it("between range renders both dates with year, no operator prefix", () => {
		renderWithTooltip(
			<PillHarness
				entry={{
					kind: "dateRange",
					key: "created_at",
					operator: "between",
					value: ["2026-04-01", "2026-04-30"],
				}}
			/>,
		);
		const pill = screen
			.getByText("Created")
			.closest("[data-slot=active-filter-pill]");
		if (!pill) throw new Error("Expected pill to be rendered");
		const value = within(pill as HTMLElement).getByRole("button", {
			name: /Created value/i,
		});
		// "Apr 1, 2026 – Apr 30, 2026" — operator "between" lives on the
		// operator token, NOT here.
		expect(value.textContent).toMatch(/2026/);
		expect(value.textContent).not.toMatch(/between/i);
	});

	it("before pill renders only the date (no double-rendered operator)", () => {
		renderWithTooltip(
			<PillHarness
				entry={{
					kind: "dateRange",
					key: "created_at",
					operator: "before",
					value: ["", "2026-04-08"],
				}}
			/>,
		);
		const pill = screen
			.getByText("Created")
			.closest("[data-slot=active-filter-pill]");
		if (!pill) throw new Error("Expected pill to be rendered");
		const value = within(pill as HTMLElement).getByRole("button", {
			name: /Created value/i,
		});
		// Operator token shows "before". Value token is JUST the date.
		expect(value.textContent).not.toMatch(/before/i);
		expect(value.textContent).toMatch(/2026/);
	});

	it("is pill renders the single date with year", () => {
		renderWithTooltip(
			<PillHarness
				entry={{
					kind: "dateRange",
					key: "created_at",
					operator: "is",
					value: ["2026-04-15", "2026-04-15"],
				}}
			/>,
		);
		const pill = screen
			.getByText("Created")
			.closest("[data-slot=active-filter-pill]");
		if (!pill) throw new Error("Expected pill to be rendered");
		const value = within(pill as HTMLElement).getByRole("button", {
			name: /Created value/i,
		});
		expect(value.textContent).toMatch(/2026/);
		expect(value.textContent).not.toMatch(/is/i);
	});
});

async function pickOperator(
	user: ReturnType<typeof userEvent.setup>,
	name: string,
) {
	await user.click(screen.getByRole("button", { name: "Created operator" }));
	await user.click(await screen.findByRole("menuitemradio", { name }));
}

function selectedDays(): string[] {
	return within(screen.getByRole("grid"))
		.queryAllByRole("gridcell", { selected: true })
		.map((cell) => cell.textContent);
}

describe("ActiveFilters — dateRange operator change", () => {
	type Tuple = readonly [string, string];

	/** Keeps only the `[after, before]` URL tuple and infers the operator
	 *  from it on each render, as the URL contract does. */
	function UrlHarness({ initial }: { initial: Tuple }) {
		const [value, setValue] = useState<Tuple>(initial);
		const [after, before] = value;
		const operator =
			after && before
				? after === before
					? "is"
					: "between"
				: after
					? "after"
					: "before";
		return (
			<>
				<ActiveFilters
					fields={[CREATED_AT_FIELD]}
					state={[{ kind: "dateRange", key: "created_at", operator, value }]}
					onChange={([next]) => {
						if (next?.kind !== "dateRange")
							throw new Error("Expected dateRange");
						setValue(next.value);
					}}
				/>
				<output data-testid="url">{JSON.stringify(value)}</output>
			</>
		);
	}

	function expectFilter(operator: string, value: Tuple) {
		expect(
			screen.getByRole("button", { name: "Created operator" }),
		).toHaveTextContent(operator);
		expect(screen.getByTestId("url")).toHaveTextContent(JSON.stringify(value));
	}

	it.each<{ from: Tuple; operator: string; to: Tuple }>([
		{ from: ["2026-09-01", ""], operator: "before", to: ["", "2026-09-01"] },
		{ from: ["", "2026-09-01"], operator: "after", to: ["2026-09-01", ""] },
		{
			from: ["2026-09-01", "2026-09-30"],
			operator: "after",
			to: ["2026-09-01", ""],
		},
		{
			from: ["2026-09-01", "2026-09-30"],
			operator: "before",
			to: ["", "2026-09-30"],
		},
		{
			from: ["", "2026-09-01"],
			operator: "is",
			to: ["2026-09-01", "2026-09-01"],
		},
		{
			from: ["2026-09-01", "2026-09-01"],
			operator: "before",
			to: ["", "2026-09-01"],
		},
	])("moves $from to $operator", async ({ from, operator, to }) => {
		const user = userEvent.setup();
		renderWithTooltip(<UrlHarness initial={from} />);

		await pickOperator(user, operator);

		await waitFor(() => expectFilter(operator, to));
	});

	it.each<{ from: Tuple; day: RegExp; to: Tuple }>([
		{
			from: ["2026-09-01", ""],
			day: /September 15, 2026/,
			to: ["2026-09-01", "2026-09-15"],
		},
		{
			from: ["", "2026-09-15"],
			day: /September 1, 2026/,
			to: ["2026-09-01", "2026-09-15"],
		},
	])(
		"keeps $from until the other bound is picked for between",
		async ({ from, day, to }) => {
			const user = userEvent.setup();
			renderWithTooltip(<UrlHarness initial={from} />);

			await pickOperator(user, "between");

			const calendar = await screen.findByRole("grid");
			expect(screen.getByTestId("url")).toHaveTextContent(JSON.stringify(from));
			await user.click(within(calendar).getByRole("button", { name: day }));

			await waitFor(() => expectFilter("between", to));
		},
	);

	it("puts the focus in the range calendar after a keyboard pick of between", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<UrlHarness initial={["2026-09-01", ""]} />);
		screen.getByRole("button", { name: "Created operator" }).focus();
		await user.keyboard("{Enter}");
		const between = await screen.findByRole("menuitemradio", {
			name: "between",
		});
		await waitForMenuFocus();
		await user.keyboard("{End}");
		await waitFor(() => expect(between).toHaveFocus());
		await user.keyboard("{Enter}");

		const calendar = await screen.findByRole("grid");
		await waitFor(() =>
			expect(
				within(calendar).getByRole("button", { name: /September 1, 2026/ }),
			).toHaveFocus(),
		);
	});

	it("keeps the panel calendar on the URL date after a chip switch", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<UrlHarness initial={["2026-09-01", "2026-09-30"]} />);
		await user.click(screen.getByRole("button", { name: "Created value" }));

		await user.click(await screen.findByRole("button", { name: "before" }));
		await waitFor(() => expectFilter("before", ["", "2026-09-30"]));
		expect(selectedDays()).toEqual(["30"]);

		await user.click(screen.getByRole("button", { name: "between" }));
		expect(selectedDays()).toEqual(["30"]);
		await user.click(
			within(screen.getByRole("grid")).getByRole("button", {
				name: /September 10, 2026/,
			}),
		);
		await waitFor(() => expectFilter("between", ["2026-09-10", "2026-09-30"]));
	});
});

describe("MultiOption — render slot + async search", () => {
	const USERS_FIELD: UiFilterField = {
		key: "started_by",
		label: "Started by",
		kind: "multiOption",
		options: [
			{ value: "u1", label: "Alice Smith" },
			{ value: "u2", label: "Bob Jones" },
		],
		// `renderOption` slot — invoked instead of the default row.
		renderOption: (option) => (
			<span data-testid={`row-${option.value}`}>★ {option.label}</span>
		),
	};

	it("invokes the `renderOption` slot for each row when present", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[USERS_FIELD]} />);

		await openFieldPicker(user);
		await user.click(
			await screen.findByRole("option", { name: /Started by/i }),
		);

		// Both rows render via the slot (★ prefix proves it ran).
		expect(await screen.findByTestId("row-u1")).toHaveTextContent(
			"★ Alice Smith",
		);
		expect(screen.getByTestId("row-u2")).toHaveTextContent("★ Bob Jones");
	});

	it("clicking a `renderOption`-rendered row commits its value (regression: slot must not break selection)", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[USERS_FIELD]} />);

		await openFieldPicker(user);
		await user.click(
			await screen.findByRole("option", { name: /Started by/i }),
		);
		await user.click(
			await screen.findByRole("option", { name: /Alice Smith/i }),
		);
		expect(screen.getByTestId("state")).toHaveTextContent('"value":["u1"]');

		// Click Bob too — multiOption stays open, both selected.
		await user.click(await screen.findByRole("option", { name: /Bob Jones/i }));
		expect(screen.getByTestId("state")).toHaveTextContent(
			'"value":["u1","u2"]',
		);
	});

	it("draws the facet count beside a `renderOption` row", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<Harness fields={[{ ...USERS_FIELD, counts: { u1: 7 } }]} />,
		);

		await openFieldPicker(user);
		await user.click(
			await screen.findByRole("option", { name: /Started by/i }),
		);

		expect(
			await screen.findByRole("option", { name: /Alice Smith/i }),
		).toHaveTextContent("★ Alice Smith7");
	});

	it("does not filter the options when `onSearchChange` is set (async-search mode)", async () => {
		const user = userEvent.setup();
		const searches: string[] = [];
		const ASYNC_FIELD: UiFilterField = {
			...USERS_FIELD,
			searchValue: "",
			onSearchChange: (q) => {
				searches.push(q);
			},
		};
		renderWithTooltip(<Harness fields={[ASYNC_FIELD]} />);

		await openFieldPicker(user);
		await user.click(
			await screen.findByRole("option", { name: /Started by/i }),
		);

		// Type "zzz" — would normally exclude both rows. With
		// `onSearchChange` set, the server filters, so both rows remain.
		const input = await screen.findByPlaceholderText(/Filter started by/i);
		await user.type(input, "zzz");

		await screen.findByTestId("row-u1");
		expect(screen.getByTestId("row-u2")).toBeInTheDocument();

		// Debounced upstream search receives the value.
		await new Promise((resolve) => {
			setTimeout(resolve, 350);
		});
		expect(searches.some((s) => s === "zzz")).toBe(true);
	});
});

function rowLabels(panel: HTMLElement) {
	return within(panel)
		.getAllByRole("option")
		.map((row) => row.textContent);
}

async function openPanel(
	user: ReturnType<typeof userEvent.setup>,
	fieldLabel: string,
) {
	await openFieldPicker(user);
	await user.click(await screen.findByRole("option", { name: fieldLabel }));
	const panel = valuePanel();
	if (!panel) throw new Error("Expected the value panel to be open");
	return panel;
}

describe("Option panels — identity, selection state, keyboard", () => {
	const SAME_LABEL_OPTIONS = [
		{ value: "r1", label: "Group X" },
		{ value: "r2", label: "Group X" },
	];
	const REVIEWERS_FIELD: UiFilterField = {
		key: "reviewers",
		label: "Reviewers",
		kind: "multiOption",
		options: SAME_LABEL_OPTIONS,
	};

	it("multiOption picks the value of the highlighted row when two rows share a label", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[REVIEWERS_FIELD]} />);

		await openPanel(user, "Reviewers");
		await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

		expect(screen.getByTestId("state")).toHaveTextContent('"value":["r2"]');
	});

	it("multiOption picks the first match on Enter after typing", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[STATUS_FIELD]} />);

		const panel = await openPanel(user, "Status");
		await user.type(
			within(panel).getByPlaceholderText("Filter status…"),
			"comp{Enter}",
		);

		expect(screen.getByTestId("state")).toHaveTextContent(
			'"value":["completed"]',
		);
	});

	it("multiOption selects only the clicked row when two rows share a label", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[REVIEWERS_FIELD]} />);

		const panel = await openPanel(user, "Reviewers");
		const rows = within(panel).getAllByRole("option", { name: "Group X" });
		const second = rows[1];
		if (second === undefined) throw new Error("Expected two Group X rows.");
		await user.click(second);

		expect(screen.getByTestId("state")).toHaveTextContent('"value":["r2"]');
		expect(rows[0]).toHaveAttribute("aria-selected", "false");
		expect(rows[1]).toHaveAttribute("aria-selected", "true");
	});

	it("multiOption marks each chosen row as selected in a multiselectable list", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<Harness
				fields={[TAGS_FIELD]}
				initialState={[
					{
						key: "tags",
						operator: "isAnyOf",
						value: ["alpha", "gamma"],
						kind: "multiOption",
					},
				]}
			/>,
		);

		const panel = await openPanel(user, "Tags");
		expect(within(panel).getByRole("listbox")).toHaveAttribute(
			"aria-multiselectable",
			"true",
		);
		expect(
			within(panel)
				.getAllByRole("option", { selected: true })
				.map((row) => row.textContent),
		).toEqual(["Alpha", "Gamma"]);
	});

	it("multiOption keeps a picked row in place until the panel opens again", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[TAGS_FIELD]} />);

		const panel = await openPanel(user, "Tags");
		await user.click(within(panel).getByRole("option", { name: "Gamma" }));
		expect(rowLabels(panel)).toEqual(["Alpha", "Beta", "Gamma"]);

		await user.keyboard("{Escape}{Escape}");
		await waitFor(() => expect(valuePanel()).toBeNull());
		expect(rowLabels(await openPanel(user, "Tags"))).toEqual([
			"Gamma",
			"Alpha",
			"Beta",
		]);
	});

	it("multiOption keeps the typed search after a pick", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[TAGS_FIELD]} />);

		const panel = await openPanel(user, "Tags");
		const input = within(panel).getByPlaceholderText("Filter tags…");
		await user.type(input, "a");
		await user.click(within(panel).getByRole("option", { name: "Beta" }));

		expect(screen.getByTestId("state")).toHaveTextContent('"value":["beta"]');
		expect(input).toHaveValue("a");
	});

	it("ArrowLeft moves the caret in a non-empty search, and goes back at caret 0", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<Harness fields={[TAGS_FIELD]} />);

		const panel = await openPanel(user, "Tags");
		const input =
			within(panel).getByPlaceholderText<HTMLInputElement>("Filter tags…");
		await user.type(input, "al");
		await user.keyboard("{ArrowLeft}{ArrowLeft}");

		expect(valuePanel()).not.toBeNull();
		expect(input.selectionStart).toBe(0);

		await user.keyboard("{ArrowLeft}");
		expect(valuePanel()).toBeNull();
	});

	it("Escape in the search closes the value panel and keeps the field list and the value", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<Harness
				fields={[TAGS_FIELD]}
				initialState={[
					{
						key: "tags",
						operator: "isAnyOf",
						value: ["alpha"],
						kind: "multiOption",
					},
				]}
			/>,
		);

		await openPanel(user, "Tags");
		await user.keyboard("{Escape}");

		expect(valuePanel()).toBeNull();
		expect(screen.getByRole("option", { name: /Tags/i })).toBeInTheDocument();
		expect(screen.getByTestId("state")).toHaveTextContent('"value":["alpha"]');
	});
});
