import { Combobox } from "@geonosis/ui/components/combobox";
import { overlayStack } from "@geonosis/ui/overlay-layer";
import { setupViewport } from "@geonosis/ui/testing/viewport";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

interface Hit {
	id: string;
	name: string;
	subtitle: string;
}

const HITS: readonly Hit[] = [
	{ id: "a", name: "Web app", subtitle: "WEB · Core team" },
	{ id: "b", name: "Phone app", subtitle: "PHO · Mobile team" },
];

interface HarnessProps {
	initial?: Hit | null;
	onQueryChange?: (query: string) => void;
	loading?: boolean;
}

function Harness({ initial = null, onQueryChange, loading }: HarnessProps) {
	const [value, setValue] = useState<Hit | null>(initial);
	return (
		<div>
			<Combobox<Hit>
				value={value}
				onValueChange={setValue}
				items={HITS}
				getKey={(h) => h.id}
				getLabel={(h) => h.name}
				getDescription={(h) => h.subtitle}
				onQueryChange={onQueryChange}
				loading={loading}
				placeholder="Search projects..."
				aria-label="Project"
			/>
			<output data-testid="value">{value?.id ?? ""}</output>
		</div>
	);
}

/** Filters on the reported query, as a server search does. */
function AsyncHarness({
	onQueryChange,
}: {
	onQueryChange?: (query: string) => void;
}) {
	const [value, setValue] = useState<Hit | null>(null);
	const [query, setQuery] = useState("");
	return (
		<div>
			<Combobox<Hit>
				value={value}
				onValueChange={setValue}
				items={HITS.filter((hit) =>
					hit.name.toLowerCase().includes(query.toLowerCase()),
				)}
				getKey={(h) => h.id}
				getLabel={(h) => h.name}
				onQueryChange={(next) => {
					onQueryChange?.(next);
					setQuery(next);
				}}
				placeholder="Search projects..."
				aria-label="Project"
			/>
			<output data-testid="value">{value?.id ?? ""}</output>
		</div>
	);
}

/** Clears the items while a slow server search runs. */
function ServerHarness() {
	const [value, setValue] = useState<Hit | null>(null);
	const [results, setResults] = useState<readonly Hit[]>(HITS);
	const [loading, setLoading] = useState(false);
	return (
		<div>
			<Combobox<Hit>
				value={value}
				onValueChange={setValue}
				items={loading ? [] : results}
				getKey={(h) => h.id}
				getLabel={(h) => h.name}
				onQueryChange={(next) => {
					setLoading(true);
					setTimeout(() => {
						setResults(
							HITS.filter((hit) =>
								hit.name.toLowerCase().includes(next.toLowerCase()),
							),
						);
						setLoading(false);
					}, 100);
				}}
				loading={loading}
				placeholder="Search projects..."
				aria-label="Project"
			/>
			<output data-testid="value">{value?.id ?? ""}</output>
		</div>
	);
}

async function openPopup(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("combobox", { name: "Project" }));
	return screen.findByPlaceholderText("Search projects...");
}

describe("<Combobox>", () => {
	it("shows one combobox while closed, with the placeholder", () => {
		render(<Harness />);
		const comboboxes = screen.getAllByRole("combobox");
		expect(comboboxes).toHaveLength(1);
		expect(comboboxes[0]).toHaveTextContent("Search projects...");
	});

	it("shows the selected item and its description in the trigger", () => {
		render(<Harness initial={HITS[0]} />);
		const trigger = screen.getByRole("combobox", { name: "Project" });
		expect(trigger).toHaveTextContent("Web app");
		expect(trigger).toHaveTextContent("WEB · Core team");
	});

	it("selects an item, closes the popup, and marks the item as selected", async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await openPopup(user);
		await user.click(await screen.findByRole("option", { name: /Phone app/ }));
		expect(screen.getByTestId("value")).toHaveTextContent("b");
		await waitFor(() =>
			expect(screen.queryByRole("listbox")).not.toBeInTheDocument(),
		);

		await openPopup(user);
		expect(
			await screen.findByRole("option", { name: /Phone app/ }),
		).toHaveAttribute("aria-selected", "true");
	});

	it("does not pick an item when the user types on the closed trigger", async () => {
		const user = userEvent.setup();
		render(<Harness />);
		screen.getByRole("combobox", { name: "Project" }).focus();
		await user.keyboard("m");
		expect(screen.getByTestId("value")).toHaveTextContent("");
	});

	it.each(["{Enter}", " "])("opens on %s from the trigger", async (key) => {
		const user = userEvent.setup();
		render(<Harness />);
		screen.getByRole("combobox", { name: "Project" }).focus();
		await user.keyboard(key);
		const input = await screen.findByPlaceholderText("Search projects...");
		// The popup shows the input before it moves the focus into it.
		await waitFor(() => expect(input).toHaveFocus());
	});

	it("keeps the selection when the selected item is picked again", async () => {
		const user = userEvent.setup();
		render(<Harness initial={HITS[0]} />);
		await openPopup(user);
		await user.click(await screen.findByRole("option", { name: /Web app/ }));
		expect(screen.getByTestId("value")).toHaveTextContent("a");
	});

	it("matches the description without a query callback", async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await openPopup(user);
		await user.type(
			await screen.findByPlaceholderText("Search projects..."),
			"mobile",
		);
		await waitFor(() =>
			expect(
				screen.getAllByRole("option").map((option) => option.textContent),
			).toEqual(["Phone appPHO · Mobile team"]),
		);
	});

	it("reports the search once, after a pause", async () => {
		const user = userEvent.setup();
		const onQueryChange = vi.fn();
		render(<Harness onQueryChange={onQueryChange} />);
		await openPopup(user);
		await user.type(
			await screen.findByPlaceholderText("Search projects..."),
			"app",
		);
		expect(onQueryChange).not.toHaveBeenCalledWith("app");
		await waitFor(() => expect(onQueryChange).toHaveBeenCalledWith("app"));
		expect(onQueryChange).not.toHaveBeenCalledWith("kra");
	});

	it("puts the open popup on the overlay stack", async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await openPopup(user);
		expect(overlayStack.getState().layers.map((layer) => layer.kind)).toEqual([
			"popover",
		]);
		await user.keyboard("{Escape}");
		await waitFor(() => expect(overlayStack.getState().layers).toHaveLength(0));
	});

	it("announces the loading state and hides the items", async () => {
		const user = userEvent.setup();
		render(<Harness onQueryChange={() => {}} loading />);
		await openPopup(user);
		expect(
			(await screen.findByText("Searching…")).closest("[role=status]"),
		).toHaveAttribute("aria-live", "polite");
		expect(screen.queryByRole("option")).not.toBeInTheDocument();
	});

	it("names the search input like the trigger", async () => {
		const user = userEvent.setup();
		render(<Harness />);
		expect(await openPopup(user)).toHaveAccessibleName("Project");
	});

	it("picks the first match on Enter after a search", async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(await openPopup(user), "pho");
		await user.keyboard("{Enter}");
		expect(screen.getByTestId("value")).toHaveTextContent("b");
	});

	it("picks nothing on Enter before the search results arrive", async () => {
		const user = userEvent.setup();
		render(<AsyncHarness />);
		await user.type(await openPopup(user), "pho");
		expect(screen.getByText("Searching…")).toBeInTheDocument();
		expect(screen.queryByRole("option")).toBeNull();

		await user.keyboard("{Enter}");
		expect(screen.getByTestId("value")).toHaveTextContent("");
	});

	it("keeps the highlight on the first new row after an early ArrowDown", async () => {
		const user = userEvent.setup();
		render(<AsyncHarness />);
		await user.type(await openPopup(user), "app");
		await user.keyboard("{ArrowDown}");
		await screen.findByRole("option", { name: /Phone/ });
		await user.keyboard("{Enter}");
		expect(screen.getByTestId("value")).toHaveTextContent("a");
	});

	it("highlights the first result of a server search that cleared the items", async () => {
		const user = userEvent.setup();
		render(<ServerHarness />);
		await user.type(await openPopup(user), "pho");
		await screen.findByRole("option", { name: /Phone/ });
		await user.keyboard("{Enter}");
		expect(screen.getByTestId("value")).toHaveTextContent("b");
	});

	it("picks the first match on Enter after the search results arrive", async () => {
		const user = userEvent.setup();
		render(<AsyncHarness />);
		await user.type(await openPopup(user), "pho");
		await screen.findByRole("option", { name: /Phone/ });
		await user.keyboard("{Enter}");
		expect(screen.getByTestId("value")).toHaveTextContent("b");
	});

	it("reports the cleared search at once when the popup closes", async () => {
		const user = userEvent.setup();
		const onQueryChange = vi.fn();
		render(<AsyncHarness onQueryChange={onQueryChange} />);
		await user.type(await openPopup(user), "pho");
		await waitFor(() => expect(onQueryChange).toHaveBeenLastCalledWith("pho"));

		await user.keyboard("{Escape}");
		expect(onQueryChange).toHaveBeenLastCalledWith("");

		await openPopup(user);
		expect(await screen.findAllByRole("option")).toHaveLength(2);
	});
});

async function openSheet(user: ReturnType<typeof userEvent.setup>) {
	await user.click(screen.getByRole("combobox", { name: "Project" }));
	return screen.findByRole("dialog", { name: "Project" });
}

describe("<Combobox> on a phone", () => {
	setupViewport({ initial: "mobile" });

	it("opens a sheet with the search input above the items", async () => {
		const user = userEvent.setup();
		render(<Harness />);

		const sheet = await openSheet(user);

		const input = within(sheet).getByPlaceholderText("Search projects...");
		const [first] = within(sheet).getAllByRole("option");
		expect(first).toBeDefined();
		expect(
			input.compareDocumentPosition(first as Node) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("selects an item and closes the sheet", async () => {
		const user = userEvent.setup();
		render(<Harness />);
		const sheet = await openSheet(user);

		await user.click(within(sheet).getByRole("option", { name: /Phone app/ }));

		expect(screen.getByTestId("value")).toHaveTextContent("b");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});

	it("filters the items as the user types", async () => {
		const user = userEvent.setup();
		render(<Harness />);
		const sheet = await openSheet(user);

		await user.type(
			within(sheet).getByPlaceholderText("Search projects..."),
			"mob",
		);

		await waitFor(() =>
			expect(within(sheet).getAllByRole("option")).toHaveLength(1),
		);
	});

	it("starts each visit with an empty search", async () => {
		const user = userEvent.setup();
		render(<Harness />);
		const sheet = await openSheet(user);
		await user.type(
			within(sheet).getByPlaceholderText("Search projects..."),
			"mob",
		);
		await user.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

		const again = await openSheet(user);

		expect(
			within(again).getByPlaceholderText("Search projects..."),
		).toHaveValue("");
		expect(within(again).getAllByRole("option")).toHaveLength(2);
	});
});
