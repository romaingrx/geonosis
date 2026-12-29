import {
	CommandPalette,
	type PaletteRecord,
	type PaletteRecords,
	type PaletteRecordSearch,
} from "@geonosis/ui/commands";
import { defineCommands } from "@geonosis/ui/commands/catalog";
import {
	CommandsProvider,
	SpecMenuItem,
} from "@geonosis/ui/commands/components";
import { COMMAND_GROUPS } from "@geonosis/ui/commands/groups";
import { useRegisterCommand } from "@geonosis/ui/commands/hooks";
import { openPicker, pickerInput } from "@geonosis/ui/commands/picker";
import {
	activateGlobalScope,
	activateScope,
	runCommand,
} from "@geonosis/ui/commands/store";
import {
	resetScopeCatalogForTests,
	type CommandSpec,
	declareScope,
} from "@geonosis/ui/commands/types";
import {
	ActionMenu,
	ActionMenuContent,
	ActionMenuTrigger,
} from "@geonosis/ui/components/action-menu";
import { INTENT_PRELOAD_DELAY_MS } from "@geonosis/ui/constants";
import { FileIcon } from "@geonosis/ui/icons";
import type { QueryErrorDisplay } from "@geonosis/ui/patterns/query-error";
import {
	openCommandPalette,
	testCommandId,
	modKey,
} from "@geonosis/ui/testing";
import { msg } from "@lingui/core/macro";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, use, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const OTHER = "test:palette-other";
const MOVE = testCommandId("test.move");

const defineCatalog = () => defineCommands({ global: { commands: {} } });

let catalog = defineCatalog();
let otherScope = declareScope(OTHER, ["other"]);

beforeEach(() => {
	resetScopeCatalogForTests();
	catalog = defineCatalog();
	otherScope = declareScope(OTHER, ["other"]);
});

interface Office {
	id: number;
}

/** A toy command that asks for a typed value. */
function moveSpec(onPick: (office: Office) => void = () => {}): CommandSpec {
	return {
		id: MOVE,
		label: "Move to office",
		...pickerInput<Office>(() => ({
			title: "Move to office",
			placeholder: "Pick an office",
			items: [
				{ value: { id: 1 }, label: "Brussels", current: true },
				{ value: { id: 2 }, label: "Liège", keywords: ["Luik"] },
				{ value: { id: 3 }, label: "Liège" },
			],
			onSelect: onPick,
		})),
	};
}

function Probes({
	onRename,
	onPick,
}: {
	onRename?: () => void;
	onPick?: (office: Office) => void;
}) {
	useRegisterCommand({
		id: testCommandId("test.rename"),
		label: "Rename record",
		keywords: ["title"],
		scope: catalog.global.id,
		group: COMMAND_GROUPS.Layout,
		run: () => onRename?.(),
	});
	useRegisterCommand({
		id: testCommandId("test.disabled"),
		label: "Archive record",
		scope: catalog.global.id,
		enabled: false,
		run: () => {},
	});
	useRegisterCommand({
		id: testCommandId("test.key-only"),
		label: "Next row",
		shortcuts: ["J"],
		scope: catalog.global.id,
		hideFrom: ["palette"],
		run: () => {},
	});
	useRegisterCommand({
		id: testCommandId("test.inactive"),
		label: "Row command",
		group: COMMAND_GROUPS.Navigation,
		scope: otherScope,
		run: () => {},
	});
	useRegisterCommand({ ...moveSpec(onPick), scope: catalog.global.id });
	return null;
}

/** One command of each shared group, registered in the reverse order. */
function GroupProbes() {
	useRegisterCommand({
		id: testCommandId("test.shortcuts"),
		label: "Keyboard shortcuts",
		scope: catalog.global.id,
		group: COMMAND_GROUPS.Help,
		run: () => {},
	});
	useRegisterCommand({
		id: testCommandId("test.toggle-sidebar"),
		label: "Toggle sidebar",
		scope: catalog.global.id,
		group: COMMAND_GROUPS.Layout,
		run: () => {},
	});
	useRegisterCommand({
		id: testCommandId("test.new-issue"),
		label: "New issue",
		scope: catalog.global.id,
		group: COMMAND_GROUPS.Create,
		run: () => {},
	});
	useRegisterCommand({
		id: testCommandId("test.go-issues"),
		label: "Go to issues",
		scope: catalog.global.id,
		group: COMMAND_GROUPS.Navigation,
		run: () => {},
	});
	return null;
}

function WordProbes() {
	useRegisterCommand({
		id: testCommandId("test.org-members"),
		label: "Organization members",
		scope: catalog.global.id,
		run: () => {},
	});
	useRegisterCommand({
		id: testCommandId("test.org-chart"),
		label: "Members org chart",
		scope: catalog.global.id,
		run: () => {},
	});
	useRegisterCommand({
		id: testCommandId("test.go-settings"),
		label: "Go to settings",
		scope: catalog.global.id,
		run: () => {},
	});
	useRegisterCommand({
		id: testCommandId("test.settings-go"),
		label: "Settings go",
		scope: catalog.global.id,
		run: () => {},
	});
	return null;
}

const MANAGERS = [
	"Sophie Lambert",
	"Romain Graux",
	"Luc Dupont",
	"Marc Janssens",
	"Anna Garcia",
];

/** A picker and a plain command whose labels hold "gar" only as letters in order. */
function RankingProbes() {
	useRegisterCommand({
		id: testCommandId("test.assign-manager"),
		label: "Assign manager",
		scope: catalog.global.id,
		...pickerInput<string>(() => ({
			title: "Manager",
			placeholder: "Assign to…",
			items: MANAGERS.map((name) => ({ value: name, label: name })),
			onSelect: () => {},
		})),
	});
	useRegisterCommand({
		id: testCommandId("test.toggle-sidebar"),
		label: "Toggle sidebar",
		scope: catalog.global.id,
		run: () => {},
	});
	return null;
}

const MEMBERS_FAILED: QueryErrorDisplay = {
	title: "The members did not load.",
	severity: "error",
	retryable: true,
};

/** A load that a retry cannot fix, as a 404 is. */
class GoneError extends Error {
	override name = "GoneError";
}

function describeError(error: unknown): QueryErrorDisplay {
	if (!(error instanceof Error)) throw error;
	return {
		title: error.message,
		severity: "error",
		retryable: !(error instanceof GoneError),
	};
}

function renderPalette(
	ui: ReactNode,
	findRecords?: (search: string, type: string | null) => PaletteRecordSearch,
	types: PaletteRecords["types"] = [],
) {
	const records: PaletteRecords | undefined = findRecords && {
		types,
		Records: ({ search, type, children }) =>
			children(findRecords(search, type)),
		describeError,
	};
	render(
		<CommandsProvider>
			<CommandPalette scope={catalog.global} records={records} />
			{ui}
		</CommandsProvider>,
	);
	act(() => {
		activateGlobalScope(catalog.global.id);
	});
	return userEvent.setup();
}

function optionTexts(container: HTMLElement = document.body): string[] {
	return within(container)
		.getAllByRole("option")
		.map((o) => o.textContent);
}

function RecordProbe() {
	useRegisterCommand({
		id: testCommandId("test.edit-record"),
		label: "Edit",
		scope: otherScope,
		subject: "Invoice 42",
		run: () => {},
	});
	return null;
}

/** A record command that the search "rename" finds only by a keyword. */
function PrintProbe() {
	useRegisterCommand({
		id: testCommandId("test.print-record"),
		label: "Print",
		keywords: ["rename"],
		scope: otherScope,
		subject: "Invoice 42",
		run: () => {},
	});
	return null;
}

describe("CommandPalette — root page", () => {
	it("lists the enabled commands of the active scopes on Mod+K, except the hidden ones", async () => {
		const user = renderPalette(<Probes />);
		const dialog = await openCommandPalette(user);

		expect(optionTexts(dialog)).toEqual(["Rename record", "Move to office"]);
	});

	it("lists the commands of the context before the global ones", async () => {
		const user = renderPalette(<Probes />);
		act(() => {
			activateScope(otherScope);
		});
		const dialog = await openCommandPalette(user);

		expect(optionTexts(dialog)).toEqual([
			"Row command",
			"Rename record",
			"Move to office",
		]);
	});

	it("lists the commands of a record under its name, before the groups", async () => {
		const user = renderPalette(
			<>
				<Probes />
				<RecordProbe />
			</>,
		);
		act(() => {
			activateScope(otherScope);
		});
		const dialog = await openCommandPalette(user);

		const section = within(dialog).getByRole("group", { name: "Invoice 42" });
		expect(optionTexts(section)).toEqual(["Edit"]);
		expect(optionTexts(dialog)).toEqual([
			"Edit",
			"Row command",
			"Rename record",
			"Move to office",
		]);
	});

	it("names the record under the input while its commands come first", async () => {
		const user = renderPalette(
			<>
				<Probes />
				<RecordProbe />
			</>,
		);
		act(() => {
			activateScope(otherScope);
		});
		const dialog = await openCommandPalette(user);

		expect(
			within(dialog).getByText("Invoice 42", { selector: "p" }),
		).toBeInTheDocument();
	});

	it("does not name the record when a better match comes before its commands", async () => {
		const user = renderPalette(
			<>
				<Probes />
				<PrintProbe />
			</>,
		);
		act(() => {
			activateScope(otherScope);
		});
		const dialog = await openCommandPalette(user);

		await user.keyboard("rename");

		expect(optionTexts(dialog)).toEqual(["Rename record", "Print"]);
		expect(
			within(dialog).queryByText("Invoice 42", { selector: "p" }),
		).not.toBeInTheDocument();
	});

	it("lists Go to, then Create, then the other groups, and Help last", async () => {
		const user = renderPalette(<GroupProbes />);
		const dialog = await openCommandPalette(user);

		expect(optionTexts(dialog)).toEqual([
			"Go to issues",
			"New issue",
			"Toggle sidebar",
			"Keyboard shortcuts",
		]);
	});

	it("finds a command by each word of the search, in any order, after the matches of the whole search", async () => {
		const user = renderPalette(<WordProbes />);
		await openCommandPalette(user);

		await user.keyboard("members org");

		expect(optionTexts()).toEqual([
			"Members org chart",
			"Organization members",
		]);
	});

	it("puts a match of the whole search on its letters before a match of each word", async () => {
		const user = renderPalette(<WordProbes />);
		await openCommandPalette(user);

		await user.keyboard("go se");

		expect(optionTexts()).toEqual(["Go to settings", "Settings go"]);
	});

	it("does not find a command by words that match only by their letters", async () => {
		const user = renderPalette(<WordProbes />);
		await openCommandPalette(user);

		await user.keyboard("mbrs orgn");

		expect(screen.queryAllByRole("option")).toEqual([]);
	});

	it("filters by the search and runs the command on Enter", async () => {
		const onRename = vi.fn();
		const user = renderPalette(<Probes onRename={onRename} />);
		await openCommandPalette(user);

		await user.keyboard("renam");
		expect(optionTexts()).toEqual(["Rename record"]);
		await user.keyboard("{Enter}");

		expect(onRename).toHaveBeenCalledOnce();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("lists the values of a picker for a search, after the picker name", async () => {
		const onPick = vi.fn<(office: Office) => void>();
		const user = renderPalette(<Probes onPick={onPick} />);
		const dialog = await openCommandPalette(user);

		await user.keyboard("luik");
		expect(optionTexts(dialog)).toEqual(["Move to office: Liège"]);

		await user.keyboard("{Enter}");
		expect(onPick).toHaveBeenCalledExactlyOnceWith({ id: 2 });
	});

	it("finds a command by a keyword that its label does not hold", async () => {
		const user = renderPalette(<Probes />);
		await openCommandPalette(user);

		await user.keyboard("title");

		expect(optionTexts()).toEqual(["Rename record"]);
	});

	it("names the search when nothing matches", async () => {
		const user = renderPalette(<Probes />);
		await openCommandPalette(user);

		await user.keyboard("zzqx");

		expect(screen.queryAllByRole("option")).toEqual([]);
		expect(screen.getByText("No results for “zzqx”")).toBeVisible();
	});

	it("shows the records in their order, without the fuzzy filter, and opens one on Enter", async () => {
		const open = vi.fn<(label: string) => void>();
		const user = renderPalette(<Probes />, (search) => ({
			status: "ready",
			records:
				search.length >= 2
					? ["zz-2", "zz-1"].map((label) => ({
							key: label,
							icon: FileIcon,
							label,
							description: null,
							typeName: "Contact",
							open: () => open(label),
							preload: () => {},
							actions: { renderActions: (list) => list([]), reset: () => {} },
						}))
					: [],
		}));
		const dialog = await openCommandPalette(user);

		await user.keyboard("zz");
		// Each record row holds the hint "Actions →". CSS shows it on the
		// highlighted row only.
		expect(optionTexts()).toEqual([
			"zz-2ContactActions→",
			"zz-1ContactActions→",
		]);
		await user.keyboard("{Enter}");

		expect(open).toHaveBeenCalledExactlyOnceWith("zz-2");
		expect(dialog).not.toBeInTheDocument();
	});

	it("keeps the search to one type after its trigger and a space, until Backspace in the empty input", async () => {
		const searched = vi.fn<(search: string, type: string | null) => void>();
		const projects = searchOf(record("zz-1", () => []));
		const user = renderPalette(
			<Probes />,
			(search, type) => {
				searched(search, type);
				return projects(search);
			},
			[{ key: "vhc", trigger: "v", label: msg`Projects` }],
		);
		await openCommandPalette(user);
		const input = screen.getByRole("combobox", { name: "Search" });

		await user.keyboard("V zz");

		expect(searched).toHaveBeenLastCalledWith("zz", "vhc");
		expect(input).toHaveValue("zz");
		expect(
			screen.getByText("Projects", { selector: "[data-slot=badge]" }),
		).toBeVisible();
		// The commands do not show, only the records of the type.
		expect(optionTexts()).toEqual(["zz-1ProjectActions→"]);

		await user.keyboard("{Backspace}{Backspace}{Backspace}");

		expect(searched).toHaveBeenLastCalledWith("", null);
		expect(
			screen.queryByText("Projects", { selector: "[data-slot=badge]" }),
		).not.toBeInTheDocument();
		expect(screen.getByRole("dialog")).toBeVisible();
	});

	it("searches every type when the text before the space is not a trigger", async () => {
		const searched = vi.fn<(search: string, type: string | null) => void>();
		const user = renderPalette(
			<Probes />,
			(search, type) => {
				searched(search, type);
				return { status: "ready", records: [] };
			},
			[{ key: "vhc", trigger: "v", label: msg`Projects` }],
		);
		await openCommandPalette(user);

		await user.keyboard("blue door");

		expect(searched).toHaveBeenLastCalledWith("blue door", null);
	});

	it("says that the record search failed, and keeps the commands", async () => {
		const failed: PaletteRecordSearch = { status: "failed" };
		const user = renderPalette(<Probes />, () => failed);
		await openCommandPalette(user);

		await user.keyboard("title");

		expect(screen.getByRole("status")).toHaveTextContent(
			"The record search failed. Type again to retry.",
		);
		expect(optionTexts()).toEqual(["Rename record"]);
	});

	it("shows a searching row, and no empty row, while the records load", async () => {
		const searching: PaletteRecordSearch = { status: "searching" };
		const user = renderPalette(<Probes />, () => searching);
		await openCommandPalette(user);

		await user.keyboard("zzqx");

		expect(screen.getByRole("status")).toHaveTextContent("Searching records…");
		expect(screen.queryByText("No results for “zzqx”")).not.toBeInTheDocument();
	});

	it("puts a record whose name starts with the search before a loose match on a command", async () => {
		const user = renderPalette(
			<RankingProbes />,
			searchOf(record("Garden Central", () => [])),
		);
		const dialog = await openCommandPalette(user);

		await user.keyboard("gar");

		expect(optionTexts(dialog)[0]).toBe("Garden CentralProjectActions→");
		expect(optionTexts(dialog).slice(1)).toContain("Toggle sidebar");
	});

	it("keeps the server order of the records after a command that matches better", async () => {
		const user = renderPalette(
			<RankingProbes />,
			searchOf(
				record("Atlas 208", () => []),
				record("Sidebar Labs", () => []),
			),
		);
		const dialog = await openCommandPalette(user);

		await user.keyboard("toggle");

		expect(optionTexts(dialog)).toEqual([
			"Toggle sidebar",
			"Atlas 208ProjectActions→",
			"Sidebar LabsProjectActions→",
		]);
	});

	it("shows at most three values of a picker that matches only loosely, and every value that matches by its name", async () => {
		const user = renderPalette(<RankingProbes />);
		const dialog = await openCommandPalette(user);

		await user.keyboard("gar");

		const options = optionTexts(dialog);
		expect(options[0]).toBe("Assign manager: Anna Garcia");
		expect(
			options.filter(
				(text) =>
					text.startsWith("Assign manager: ") && !text.endsWith("Garcia"),
			),
		).toHaveLength(3);
	});

	it("shows every value of a picker whose name matches the search", async () => {
		const user = renderPalette(<RankingProbes />);
		const dialog = await openCommandPalette(user);

		await user.keyboard("manager");

		expect(optionTexts(dialog)).toHaveLength(1 + MANAGERS.length);
	});

	it("closes on Escape", async () => {
		const user = renderPalette(<Probes />);
		const dialog = await openCommandPalette(user);

		await user.keyboard("{Escape}");

		expect(dialog).not.toBeInTheDocument();
	});
});

function Theme() {
	const [theme, setTheme] = useState("light");
	useRegisterCommand({
		id: testCommandId("test.theme"),
		label: "Change theme…",
		...pickerInput(() => ({
			title: "Theme",
			placeholder: "Change theme to…",
			items: ["light", "dark"].map((value) => ({
				value,
				label: value,
				current: value === theme,
			})),
			onSelect: setTheme,
		})),
		scope: catalog.global.id,
	});
	return (
		<button type="button" onClick={() => setTheme("dark")}>
			Go dark
		</button>
	);
}

function OpenOrganizations() {
	useRegisterCommand({
		id: testCommandId("test.organizations"),
		label: "Switch organization",
		scope: catalog.global.id,
		run: () =>
			openPicker({
				title: "Switch organization",
				placeholder: "Pick an organization",
				items: [{ value: "org-1", label: "Group Dupont" }],
				onSelect: () => {},
			}),
	});
	return null;
}

describe("CommandPalette — picker page", () => {
	it("asks for a typed value and gives the choice to onSelect", async () => {
		const onPick = vi.fn<(office: Office) => void>();
		const user = renderPalette(<Probes onPick={onPick} />);
		await openCommandPalette(user);

		await user.keyboard("move{Enter}");
		const dialog = await screen.findByRole("dialog", {
			name: "Move to office",
		});
		expect(within(dialog).getByPlaceholderText("Pick an office")).toHaveFocus();
		expect(optionTexts(dialog)).toEqual([
			"BrusselsCurrent1",
			"Liège2",
			"Liège3",
		]);

		await user.keyboard("luik{Enter}");

		expect(onPick).toHaveBeenCalledExactlyOnceWith({ id: 2 });
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("closes without a call to onSelect on a pick of the current value", async () => {
		const onPick = vi.fn<(office: Office) => void>();
		const user = renderPalette(<Probes onPick={onPick} />);
		await openCommandPalette(user);

		await user.keyboard("move{Enter}");
		await screen.findByRole("dialog", { name: "Move to office" });
		await user.keyboard("{Enter}");

		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(onPick).not.toHaveBeenCalled();
	});

	it("highlights the first value of a picker opened from a lower row", async () => {
		const onPick = vi.fn<(office: Office) => void>();
		const user = renderPalette(<Probes onPick={onPick} />);
		await openCommandPalette(user);

		await user.keyboard("{ArrowDown}{Enter}");
		await screen.findByPlaceholderText("Pick an office");
		await user.keyboard("{ArrowDown}{Enter}");

		expect(onPick).toHaveBeenCalledExactlyOnceWith({ id: 2 });
	});

	it("picks a row by its digit while the search is empty", async () => {
		const onPick = vi.fn<(office: Office) => void>();
		const user = renderPalette(<Probes onPick={onPick} />);
		await openCommandPalette(user);

		await user.keyboard("move{Enter}");
		await screen.findByPlaceholderText("Pick an office");
		await user.keyboard("3");

		expect(onPick).toHaveBeenCalledExactlyOnceWith({ id: 3 });
	});

	it("types a digit into a search that is not empty", async () => {
		const user = renderPalette(<Probes />);
		await openCommandPalette(user);

		await user.keyboard("move{Enter}");
		const input = await screen.findByPlaceholderText("Pick an office");
		await user.keyboard("l2");

		expect(input).toHaveValue("l2");
	});

	it("lists the values of the latest render on the root page", async () => {
		const user = renderPalette(<Theme />);
		await user.click(screen.getByRole("button", { name: "Go dark" }));

		const dialog = await openCommandPalette(user);
		await user.keyboard("dar");

		expect(optionTexts(dialog)).toEqual(["Change theme: darkCurrent"]);
	});

	it("goes back on Backspace in an empty input, to the highlighted row", async () => {
		const user = renderPalette(<Probes />);
		await openCommandPalette(user);

		await user.keyboard("{ArrowDown}{Enter}");
		await screen.findByPlaceholderText("Pick an office");
		await user.keyboard("{Backspace}");

		const input = screen.getByRole("combobox", { name: "Search" });
		await waitFor(() => expect(input).toHaveFocus());
		expect(
			screen.getByRole("option", { name: "Move to office" }),
		).toHaveAttribute("data-highlighted");
	});

	it("goes back to the search of the commands", async () => {
		const user = renderPalette(<Probes />);
		await openCommandPalette(user);

		await user.keyboard("move{Enter}");
		await screen.findByPlaceholderText("Pick an office");
		await user.keyboard("{Backspace}");

		expect(screen.getByRole("combobox", { name: "Search" })).toHaveValue(
			"move",
		);
	});

	it("starts a new stack when a command closes the palette and opens a picker", async () => {
		const user = renderPalette(
			<>
				<Probes />
				<OpenOrganizations />
			</>,
		);
		await openCommandPalette(user);

		await user.keyboard("{ArrowDown}{ArrowDown}");
		expect(
			screen.getByRole("option", { name: "Switch organization" }),
		).toHaveAttribute("data-highlighted");
		await user.keyboard("{Enter}");
		await screen.findByPlaceholderText("Pick an organization");
		await user.keyboard("{Backspace}");

		await waitFor(() =>
			expect(
				screen.getByRole("option", { name: "Rename record" }),
			).toHaveAttribute("data-highlighted"),
		);
	});

	it("resets the search and the pages when the palette opens again", async () => {
		const user = renderPalette(<Probes />);
		await openCommandPalette(user);
		await user.keyboard("move{Enter}");
		await screen.findByPlaceholderText("Pick an office");

		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
		await openCommandPalette(user);

		expect(screen.getByRole("combobox", { name: "Search" })).toHaveValue("");
		expect(optionTexts()).toEqual(["Rename record", "Move to office"]);
	});

	it("opens on the picker page when the command runs from a closed palette", async () => {
		const user = renderPalette(<Probes />);

		await act(async () => {
			await runCommand(MOVE);
		});
		const input = within(
			await screen.findByRole("dialog", { name: "Move to office" }),
		).getByPlaceholderText("Pick an office");
		await waitFor(() => expect(input).toHaveFocus());

		await user.keyboard("{Backspace}");
		expect(
			await screen.findByRole("option", { name: "Rename record" }),
		).toBeVisible();
	});

	it("opens an imperative picker with openPicker", async () => {
		renderPalette(null);

		act(() =>
			openPicker({
				title: "Switch organization",
				placeholder: "Switch to organization…",
				items: [{ value: "org-1", label: "Group Dupont" }],
				onSelect: () => {},
			}),
		);

		expect(
			await screen.findByRole("dialog", { name: "Switch organization" }),
		).toBeInTheDocument();
		expect(optionTexts()).toEqual(["Group Dupont1"]);
	});

	it("shows the load error next to the items, and Retry closes the page and loads again", async () => {
		const retry = vi.fn<() => void>();
		const user = renderPalette(null);

		act(() =>
			openPicker({
				title: "Assignee",
				placeholder: "Assign to…",
				items: [{ value: null, label: "Nobody" }],
				loadError: { error: MEMBERS_FAILED, retry },
				onSelect: () => {},
			}),
		);

		const alert = await screen.findByRole("alert");
		expect(alert).toHaveTextContent("The members did not load.");
		expect(optionTexts()).toEqual(["Nobody1"]);
		await user.click(within(alert).getByRole("button", { name: "Retry" }));
		expect(retry).toHaveBeenCalledOnce();
		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
	});
});

/** Throws or suspends in render when `load` does, as the actions of the app. */
function ActionsOf({
	load,
	children,
}: {
	load: () => ReadonlyArray<CommandSpec>;
	children: (actions: ReadonlyArray<CommandSpec>) => ReactNode;
}) {
	return children(load());
}

const record = (
	label: string,
	loadActions: () => ReadonlyArray<CommandSpec>,
	{ open = () => {}, preload = () => {}, reset = () => {} } = {},
): PaletteRecord => ({
	key: label,
	icon: FileIcon,
	label,
	description: null,
	typeName: "Project",
	open,
	preload,
	actions: {
		renderActions: (list) => <ActionsOf load={loadActions}>{list}</ActionsOf>,
		reset,
	},
});

function searchOf(...records: PaletteRecord[]) {
	return (search: string): PaletteRecordSearch => ({
		status: "ready",
		records: search.length >= 2 ? records : [],
	});
}

async function searchWithFakeTimers(
	preloads: Record<"first" | "second", () => void>,
) {
	const user = renderPalette(
		<Probes />,
		searchOf(
			record("zz-1", () => [], { preload: preloads.first }),
			record("zz-2", () => [], { preload: preloads.second }),
		),
	);
	await openCommandPalette(user);
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
	const input = screen.getByRole("combobox", { name: "Search" });
	act(() => {
		fireEvent.change(input, { target: { value: "zz" } });
	});
	expect(screen.getByRole("option", { name: /zz-1/ })).toHaveAttribute(
		"data-highlighted",
	);
	return input;
}

const wait = (ms: number) =>
	act(() => {
		vi.advanceTimersByTime(ms);
	});

describe("CommandPalette — preload of a highlighted record", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("preloads the highlighted record once it stays highlighted for the delay of a link", async () => {
		const first = vi.fn();
		const second = vi.fn();
		await searchWithFakeTimers({ first, second });

		wait(INTENT_PRELOAD_DELAY_MS - 1);
		expect(first).not.toHaveBeenCalled();
		wait(1);

		expect(first).toHaveBeenCalledOnce();
		expect(second).not.toHaveBeenCalled();
	});

	it("does not preload a record that the highlight leaves before the delay", async () => {
		const first = vi.fn();
		const second = vi.fn();
		const input = await searchWithFakeTimers({ first, second });

		wait(INTENT_PRELOAD_DELAY_MS - 1);
		act(() => {
			fireEvent.keyDown(input, { key: "ArrowDown" });
		});
		wait(INTENT_PRELOAD_DELAY_MS);

		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledOnce();
	});
});

function copyIdActions(): ReadonlyArray<CommandSpec> {
	return [
		{ id: testCommandId("projects.copyId"), label: "Copy ID", run: () => {} },
	];
}

async function openActions(user: ReturnType<typeof userEvent.setup>) {
	await user.keyboard("{ArrowRight}");
}

async function pressMod(user: ReturnType<typeof userEvent.setup>) {
	const mod = modKey();
	await user.keyboard(`{${mod}>}k{/${mod}}`);
}

describe("CommandPalette — actions page of a record", () => {
	it("lists the enabled actions of the highlighted record on →, and runs one without the open of the record", async () => {
		const copyUrl = vi.fn();
		const open = vi.fn();
		const actions = (): ReadonlyArray<CommandSpec> => [
			{
				id: testCommandId("projects.copyUrl"),
				label: "Copy URL",
				run: copyUrl,
			},
			{
				id: testCommandId("projects.edit"),
				label: "Edit project",
				enabled: false,
				run: () => {},
			},
		];
		const user = renderPalette(
			<Probes />,
			searchOf(record("AB-123", actions, { open })),
		);
		await openCommandPalette(user);
		await user.keyboard("ab");
		await screen.findByRole("option", { name: /AB-123/ });

		await openActions(user);
		const dialog = await screen.findByRole("dialog", { name: "AB-123" });
		expect(within(dialog).getByRole("group", { name: "AB-123" })).toBeVisible();
		expect(optionTexts(dialog)).toEqual(["Copy URL"]);
		await user.keyboard("{Enter}");

		expect(copyUrl).toHaveBeenCalledOnce();
		expect(open).not.toHaveBeenCalled();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("opens the actions page from the tap target of a record row, without the open of the record", async () => {
		const open = vi.fn();
		const user = renderPalette(
			<Probes />,
			searchOf(record("AB-123", copyIdActions, { open })),
		);
		await openCommandPalette(user);
		await user.keyboard("ab");

		await user.click(
			await screen.findByRole("button", { name: "Actions for AB-123" }),
		);

		const dialog = await screen.findByRole("dialog", { name: "AB-123" });
		expect(optionTexts(dialog)).toEqual(["Copy ID"]);
		expect(open).not.toHaveBeenCalled();
	});

	it("goes back on Backspace to the results, with their search and their highlighted record", async () => {
		const user = renderPalette(
			<Probes />,
			searchOf(record("zz-1", copyIdActions), record("zz-2", copyIdActions)),
		);
		await openCommandPalette(user);
		await user.keyboard("zz");
		await screen.findByRole("option", { name: /zz-2/ });
		await user.keyboard("{ArrowDown}");
		expect(screen.getByRole("option", { name: /zz-2/ })).toHaveAttribute(
			"data-highlighted",
		);

		await openActions(user);
		await screen.findByPlaceholderText("Search actions…");
		await user.keyboard("{Backspace}");

		const input = screen.getByRole("combobox", { name: "Search" });
		await waitFor(() => expect(input).toHaveFocus());
		expect(input).toHaveValue("zz");
		expect(screen.getByRole("option", { name: /zz-2/ })).toHaveAttribute(
			"data-highlighted",
		);
	});

	it("opens the picker of an action on top of the actions page", async () => {
		const onPick = vi.fn<(office: Office) => void>();
		const user = renderPalette(
			<Probes />,
			searchOf(record("zz-1", () => [moveSpec(onPick)])),
		);
		await openCommandPalette(user);
		await user.keyboard("zz");
		await screen.findByRole("option", { name: /zz-1/ });
		await openActions(user);
		await screen.findByPlaceholderText("Search actions…");

		await user.keyboard("{Enter}");
		await screen.findByPlaceholderText("Pick an office");
		await user.keyboard("{Backspace}");
		expect(await screen.findByPlaceholderText("Search actions…")).toBeVisible();
		await user.keyboard("{Enter}");
		await screen.findByPlaceholderText("Pick an office");
		await user.keyboard("2");

		expect(onPick).toHaveBeenCalledExactlyOnceWith({ id: 2 });
	});

	it("shows a status row while the record loads, and the error of a failed load", async () => {
		const loading = new Promise<never>(() => {});
		const failed = Promise.reject(new GoneError("The record is gone."));
		failed.catch(() => {});
		const user = renderPalette(
			<Probes />,
			searchOf(
				record("zz-1", () => use(loading)),
				record("zz-2", () => use(failed)),
			),
		);
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});
		try {
			await openCommandPalette(user);
			await user.keyboard("zz");
			await screen.findByRole("option", { name: /zz-1/ });
			await openActions(user);
			expect(await screen.findByRole("status")).toHaveTextContent(
				"Loading actions…",
			);
			expect(screen.getByRole("region", { name: "zz-1" })).toHaveTextContent(
				"zz-1",
			);

			await user.keyboard("{Backspace}{ArrowDown}");
			// The load suspends in the key event; only an awaited act retries it.
			await act(() => openActions(user));
			const alert = await screen.findByRole("alert");
			expect(alert).toHaveTextContent("The record is gone.");
			expect(
				within(alert).queryByRole("button", { name: "Retry" }),
			).not.toBeInTheDocument();
			expect(screen.getByRole("region", { name: "zz-2" })).toBeVisible();
		} finally {
			consoleError.mockRestore();
		}
	});

	it("loads the actions again on Retry after a failed load", async () => {
		const reset = vi.fn();
		// The palette resets the load when it opens the page, then on Retry.
		const loadActions = (): ReadonlyArray<CommandSpec> => {
			if (reset.mock.calls.length < 2) throw new Error("The load failed.");
			return [
				{
					id: testCommandId("projects.copyId"),
					label: "Copy ID",
					run: () => {},
				},
			];
		};
		const user = renderPalette(
			<Probes />,
			searchOf(record("zz-1", loadActions, { reset })),
		);
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});
		try {
			await openCommandPalette(user);
			await user.keyboard("zz");
			await screen.findByRole("option", { name: /zz-1/ });
			await openActions(user);
			const alert = await screen.findByRole("alert");
			expect(alert).toHaveTextContent("The load failed.");
			expect(reset).toHaveBeenCalledOnce();

			await user.click(within(alert).getByRole("button", { name: "Retry" }));

			expect(
				await screen.findByRole("option", { name: "Copy ID" }),
			).toBeVisible();
			expect(reset).toHaveBeenCalledTimes(2);
		} finally {
			consoleError.mockRestore();
		}
	});

	it("moves the caret on → while it is not at the end of the search", async () => {
		const user = renderPalette(<Probes />, searchOf(record("zz-1", () => [])));
		await openCommandPalette(user);
		await user.keyboard("zz");
		await screen.findByRole("option", { name: /zz-1/ });

		await user.keyboard("{ArrowLeft}{ArrowRight}");

		const input = screen.getByRole("combobox", { name: "Search" });
		expect(input).toHaveValue("zz");
		expect(input).toHaveProperty("selectionStart", 2);
		expect(screen.queryByPlaceholderText("Search actions…")).toBeNull();
	});

	it("opens the picker of the highlighted command on →", async () => {
		const user = renderPalette(<Probes />);
		await openCommandPalette(user);
		await user.keyboard("move to");
		expect(
			await screen.findByRole("option", { name: "Move to office" }),
		).toHaveAttribute("data-highlighted");

		await openActions(user);

		expect(await screen.findByPlaceholderText("Pick an office")).toBeVisible();
	});

	it("closes the palette on Mod+K on a record row and on the actions page", async () => {
		const user = renderPalette(
			<Probes />,
			searchOf(record("zz-1", copyIdActions)),
		);
		const dialog = await openCommandPalette(user);
		await user.keyboard("zz");
		await screen.findByRole("option", { name: /zz-1/ });

		await pressMod(user);
		await waitFor(() => expect(dialog).not.toBeInTheDocument());

		await openCommandPalette(user);
		await user.keyboard("zz");
		await screen.findByRole("option", { name: /zz-1/ });
		await openActions(user);
		await screen.findByPlaceholderText("Search actions…");
		await pressMod(user);
		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
	});
});

/** Opens the menu with a click and moves the focus to its only item. The menu
 *  loses a key that comes before it takes the focus. */
async function openRowActions(
	user: ReturnType<typeof userEvent.setup>,
	item: string,
) {
	await user.click(screen.getByRole("button", { name: "Row actions" }));
	const menu = await screen.findByRole("menu");
	await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
	await user.keyboard("{ArrowDown}");
	await waitFor(() =>
		expect(screen.getByRole("menuitem", { name: item })).toHaveFocus(),
	);
}

describe("SpecMenuItem — picker command", () => {
	it("shows the picker values as a radio submenu", async () => {
		const onPick = vi.fn<(office: Office) => void>();
		const user = userEvent.setup();
		render(
			<ActionMenu>
				<ActionMenuTrigger label="Row actions" />
				<ActionMenuContent>
					<SpecMenuItem spec={moveSpec(onPick)} />
				</ActionMenuContent>
			</ActionMenu>,
		);

		await openRowActions(user, "Move to office");
		await user.keyboard("{ArrowRight}");
		const rows = await screen.findAllByRole("menuitemradio");
		await waitFor(() => expect(rows[0]).toHaveFocus());
		expect(
			rows.map((row) => [row.textContent, row.getAttribute("aria-checked")]),
		).toEqual([
			["Brussels", "true"],
			["Liège", "false"],
			["Liège", "false"],
		]);
		await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

		expect(onPick).toHaveBeenCalledExactlyOnceWith({ id: 3 });
	});

	it("offers Retry under the values after a failed load", async () => {
		const retry = vi.fn<() => void>();
		const user = userEvent.setup();
		const spec: CommandSpec = {
			id: MOVE,
			label: "Assign",
			...pickerInput<string | null>(() => ({
				title: "Assignee",
				placeholder: "Assign to…",
				items: [{ value: null, label: "Nobody", current: true }],
				loadError: { error: MEMBERS_FAILED, retry },
				onSelect: () => {},
			})),
		};
		render(
			<ActionMenu>
				<ActionMenuTrigger label="Row actions" />
				<ActionMenuContent>
					<SpecMenuItem spec={spec} />
				</ActionMenuContent>
			</ActionMenu>,
		);

		await openRowActions(user, "Assign");
		await user.keyboard("{ArrowRight}");
		await user.click(await screen.findByRole("menuitem", { name: /Retry/ }));

		expect(retry).toHaveBeenCalledOnce();
	});
});
