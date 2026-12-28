import {
	ViewSettingsPopover,
	type ViewSettingsPopoverProps,
} from "@geonosis/ui/data-table/views";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithTooltip } from "./fixtures/render";

function Controlled(
	props: Omit<ViewSettingsPopoverProps<string>, "open" | "onOpenChange">,
) {
	const [open, setOpen] = useState(false);
	return <ViewSettingsPopover open={open} onOpenChange={setOpen} {...props} />;
}

const ORDERING_OPTIONS = [
	{ value: "created_at", label: "Created" },
	{ value: "name", label: "Name" },
];

const COLUMNS = [
	{ id: "type", label: "Type" },
	{ id: "status", label: "Status" },
	{ id: "duration", label: "Duration" },
];

/** Open the outer popover, then drill into the Display properties
 *  picker which lives in a nested popover so 70+ metric columns don't
 *  overflow the main surface. The trigger label is the visible/total
 *  summary — anything missing from the visibility map counts as visible
 *  (matches TanStack's `VisibilityState` semantics), so an empty map
 *  reads as `N/N`. */
async function openDisplayPropertiesPicker(
	user: ReturnType<typeof userEvent.setup>,
	visibleCount: number = COLUMNS.length,
) {
	await user.click(screen.getByRole("button", { name: /view settings/i }));
	const summary = `${visibleCount}/${COLUMNS.length}`;
	const trigger = await screen.findByRole("button", { name: summary });
	await user.click(trigger);
}

describe("ViewSettingsPopover", () => {
	it("lists every column inside the display-properties picker", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<Controlled
				displayProperties={{
					columns: COLUMNS,
					visibility: {},
					onVisibilityChange: () => {},
				}}
			/>,
		);
		await openDisplayPropertiesPicker(user);
		for (const col of COLUMNS) {
			// oxlint-disable-next-line no-await-in-loop -- concurrent `findBy` calls restore the act environment out of order.
			expect(await screen.findByText(col.label)).toBeInTheDocument();
		}
	});

	it("omits the ordering section when no ordering prop", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<Controlled
				displayProperties={{
					columns: COLUMNS,
					visibility: {},
					onVisibilityChange: () => {},
				}}
			/>,
		);
		await user.click(screen.getByRole("button", { name: /view settings/i }));
		expect(screen.queryByText(/ordering/i)).not.toBeInTheDocument();
	});

	it("toggles column visibility when a row is clicked", async () => {
		const user = userEvent.setup();
		const onVisibilityChange = vi.fn();
		function Harness() {
			const [visibility, setVisibility] = useState<Record<string, boolean>>({});
			return (
				<Controlled
					displayProperties={{
						columns: COLUMNS,
						visibility,
						onVisibilityChange: (next) => {
							onVisibilityChange(next);
							setVisibility(next);
						},
					}}
				/>
			);
		}
		renderWithTooltip(<Harness />);
		await openDisplayPropertiesPicker(user);

		await user.click(await screen.findByRole("option", { name: "Type" }));
		expect(onVisibilityChange).toHaveBeenLastCalledWith({ type: false });
	});

	it("renders the reset slot in the footer", async () => {
		const user = userEvent.setup();
		const onReset = vi.fn();
		renderWithTooltip(
			<Controlled
				displayProperties={{
					columns: COLUMNS,
					visibility: {},
					onVisibilityChange: () => {},
				}}
				reset={
					<button type="button" onClick={onReset}>
						Reset view
					</button>
				}
			/>,
		);
		await user.click(screen.getByRole("button", { name: /view settings/i }));
		await user.click(await screen.findByRole("button", { name: /reset/i }));
		expect(onReset).toHaveBeenCalledTimes(1);
	});

	it("opens when the owner sets open, with no click", async () => {
		renderWithTooltip(
			<ViewSettingsPopover
				open
				onOpenChange={() => {}}
				ordering={{
					options: ORDERING_OPTIONS,
					value: "created_at",
					desc: true,
					onChange: () => {},
				}}
			/>,
		);
		expect(
			await screen.findByRole("button", { name: /switch to ascending/i }),
		).toBeInTheDocument();
	});

	it("hides the reset footer without a reset slot", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<Controlled
				displayProperties={{
					columns: COLUMNS,
					visibility: {},
					onVisibilityChange: () => {},
				}}
			/>,
		);
		await user.click(screen.getByRole("button", { name: /view settings/i }));
		expect(
			screen.queryByRole("button", { name: /reset/i }),
		).not.toBeInTheDocument();
	});

	it("disables the direction toggle when ordering has no value", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<Controlled
				ordering={{
					options: ORDERING_OPTIONS,
					value: undefined,
					desc: false,
					onChange: () => {},
				}}
			/>,
		);
		await user.click(screen.getByRole("button", { name: /view settings/i }));
		const toggle = await screen.findByRole("button", {
			name: /switch to descending/i,
		});
		expect(toggle).toBeDisabled();
	});

	it("invokes ordering.onChange with flipped desc when the direction is toggled", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		renderWithTooltip(
			<Controlled
				ordering={{
					options: ORDERING_OPTIONS,
					value: "created_at",
					desc: true,
					onChange,
				}}
			/>,
		);
		await user.click(screen.getByRole("button", { name: /view settings/i }));
		await user.click(
			await screen.findByRole("button", { name: /switch to ascending/i }),
		);
		expect(onChange).toHaveBeenCalledWith("created_at", false);
	});

	it("shows the current grouping and reports the grouping the user picks", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		renderWithTooltip(
			<Controlled
				grouping={{
					options: [
						{ value: "stage", label: "Stage" },
						{ value: "assignee", label: "Assignee" },
						{ value: "none", label: "None" },
					],
					value: "stage",
					onChange,
				}}
			/>,
		);
		await user.click(screen.getByRole("button", { name: /view settings/i }));
		const grouping = await screen.findByRole("combobox", { name: "Group by" });

		expect(grouping).toHaveTextContent("Stage");
		await user.click(grouping);
		await user.click(await screen.findByRole("option", { name: "None" }));
		expect(onChange).toHaveBeenCalledWith("none");
	});
});

async function openSortPicker(
	user: ReturnType<typeof userEvent.setup>,
	currentLabel: string,
) {
	await user.click(screen.getByRole("button", { name: /view settings/i }));
	await user.click(await screen.findByRole("button", { name: currentLabel }));
	const input = await screen.findByLabelText("Search sort fields");
	await waitFor(() => expect(input).toHaveFocus());
	return input;
}

async function openProperties(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("button", { name: /view settings/i }));
	await user.click(await screen.findByRole("button", { name: "3/3" }));
	const input = await screen.findByLabelText("Search columns");
	await waitFor(() => expect(input).toHaveFocus());
	return input;
}

describe("ViewSettingsPopover — keyboard", () => {
	const GROUPED_ORDERING = [
		{ value: "created_at", label: "Created", group: "Dates" },
		{ value: "name", label: "Name", group: "Identity" },
	];
	const GROUPED_COLUMNS = [
		{ id: "name", label: "Name", group: "Identity", required: true },
		{ id: "type", label: "Type", group: "Identity" },
		{ id: "status", label: "Status", group: "State" },
	];

	it("picks a sort field with the arrows and Enter, then closes the picker", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		renderWithTooltip(
			<Controlled
				ordering={{
					options: GROUPED_ORDERING,
					value: "created_at",
					desc: true,
					onChange,
				}}
			/>,
		);
		await openSortPicker(user, "Created");
		expect(
			screen.getAllByRole("group").map((group) => group.textContent),
		).toEqual(["Clear sort", "DatesCreated", "IdentityName"]);

		await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{Enter}");

		expect(onChange).toHaveBeenCalledExactlyOnceWith("name", true);
		await waitFor(() =>
			expect(
				screen.queryByLabelText("Search sort fields"),
			).not.toBeInTheDocument(),
		);
		expect(
			screen.getByRole("button", { name: /switch to ascending/i }),
		).toBeInTheDocument();
	});

	it("hides the clear row while searching, and matches the group name", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		renderWithTooltip(
			<Controlled
				ordering={{
					options: GROUPED_ORDERING,
					value: "created_at",
					desc: false,
					onChange,
				}}
			/>,
		);
		const input = await openSortPicker(user, "Created");
		await user.type(input, "ident");

		expect(screen.queryByRole("option", { name: /Clear sort/ })).toBeNull();
		expect(screen.getAllByRole("option").map((row) => row.textContent)).toEqual(
			["Name"],
		);
		await user.keyboard("{Enter}");
		expect(onChange).toHaveBeenCalledExactlyOnceWith("name", false);
	});

	it("clears the sort from its row", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		renderWithTooltip(
			<Controlled
				ordering={{
					options: GROUPED_ORDERING,
					value: "created_at",
					desc: false,
					onChange,
				}}
			/>,
		);
		await openSortPicker(user, "Created");
		await user.keyboard("{ArrowDown}{Enter}");
		expect(onChange).toHaveBeenCalledExactlyOnceWith(undefined, false);
	});

	function PropertiesHarness({
		onVisibilityChange,
	}: {
		onVisibilityChange: (next: Record<string, boolean>) => void;
	}) {
		const [visibility, setVisibility] = useState<Record<string, boolean>>({});
		return (
			<Controlled
				displayProperties={{
					columns: GROUPED_COLUMNS,
					visibility,
					onVisibilityChange: (next) => {
						onVisibilityChange(next);
						setVisibility(next);
					},
				}}
			/>
		);
	}

	it("toggles a column on Enter, keeps the picker open, and marks visible columns as selected", async () => {
		const user = userEvent.setup();
		const onVisibilityChange = vi.fn();
		renderWithTooltip(
			<PropertiesHarness onVisibilityChange={onVisibilityChange} />,
		);
		await openProperties(user);
		expect(screen.getByRole("listbox")).toHaveAttribute(
			"aria-multiselectable",
			"true",
		);
		const name = screen.getByRole("option", { name: /Name/ });
		expect(name).toHaveAttribute("aria-disabled", "true");
		// Enter on a locked row changes nothing.
		await user.hover(name);
		expect(name).toHaveAttribute("data-highlighted");
		await user.keyboard("{Enter}");
		expect(onVisibilityChange).not.toHaveBeenCalled();

		await user.keyboard("{ArrowDown}{Enter}");

		expect(onVisibilityChange).toHaveBeenLastCalledWith({ type: false });
		expect(screen.getByLabelText("Search columns")).toBeInTheDocument();
		expect(
			screen
				.getAllByRole("option", { selected: true })
				.map((row) => row.textContent),
		).toEqual(["NameLocked", "Status"]);
	});

	it("keeps the typed search after a toggle", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<PropertiesHarness onVisibilityChange={() => {}} />);
		const input = await openProperties(user);
		await user.type(input, "sta{Enter}");

		expect(input).toHaveValue("sta");
		expect(screen.getByRole("option", { name: "Status" })).toHaveAttribute(
			"aria-selected",
			"false",
		);
	});

	it("runs the group chip on Enter and toggles no row", async () => {
		const user = userEvent.setup();
		const onVisibilityChange = vi.fn();
		renderWithTooltip(
			<PropertiesHarness onVisibilityChange={onVisibilityChange} />,
		);
		await openProperties(user);
		screen.getByTitle("Hide all in State").focus();
		// The pointer highlights "Type", which Enter in the list toggles.
		const type = screen.getByRole("option", { name: "Type" });
		await user.hover(type);
		expect(type).toHaveAttribute("data-highlighted");
		await user.keyboard("{Enter}");

		expect(onVisibilityChange).toHaveBeenCalledExactlyOnceWith({
			status: false,
		});
	});

	it("closes only the properties picker on Escape", async () => {
		const user = userEvent.setup();
		renderWithTooltip(<PropertiesHarness onVisibilityChange={() => {}} />);
		await openProperties(user);
		await user.keyboard("{Escape}");

		await waitFor(() =>
			expect(screen.queryByLabelText("Search columns")).not.toBeInTheDocument(),
		);
		expect(screen.getByRole("button", { name: "3/3" })).toBeInTheDocument();
	});
});
