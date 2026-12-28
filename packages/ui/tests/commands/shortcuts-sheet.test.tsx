import { activateLocale } from "@geonosis/i18n/activate";
import {
	SHORTCUTS_SHEET_COMMAND_ID,
	ShortcutsSheet,
} from "@geonosis/ui/commands";
import { defineCommands } from "@geonosis/ui/commands/catalog";
import { CommandsProvider } from "@geonosis/ui/commands/components";
import { COMMAND_GROUPS } from "@geonosis/ui/commands/groups";
import {
	useActivateScope,
	useRegisterCommand,
} from "@geonosis/ui/commands/hooks";
import {
	activateGlobalScope,
	activateScope,
	runCommand,
} from "@geonosis/ui/commands/store";
import {
	resetScopeCatalogForTests,
	declareScope,
	type ScopeId,
} from "@geonosis/ui/commands/types";
import { Dialog, DialogContent, DialogTitle } from "@geonosis/ui/dialog";
import { testCommandId } from "@geonosis/ui/testing";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const defineCatalog = () => defineCommands({ global: { commands: {} } });

let catalog = defineCatalog();
const TEST_SCOPE = declareScope("test:shortcuts-sheet", ["test"]);

beforeEach(() => {
	resetScopeCatalogForTests();
	catalog = defineCatalog();
	declareScope("test:shortcuts-sheet", ["test"]);
});

/** The sheet registers in the global scope, the probes in `TEST_SCOPE`. */
function activateScopes(): void {
	act(() => {
		activateGlobalScope(catalog.global.id);
		activateScope(TEST_SCOPE);
	});
}

function openSheet(): Promise<void> {
	return act(async () => {
		await runCommand(SHORTCUTS_SHEET_COMMAND_ID);
	});
}

function Probes() {
	useRegisterCommand({
		id: testCommandId("test.with-shortcut"),
		label: "Has shortcut",
		shortcuts: ["Mod+J", "Mod+Shift+J"],
		scope: TEST_SCOPE,
		group: COMMAND_GROUPS.Layout,
		run: () => {},
	});
	useRegisterCommand({
		id: testCommandId("test.menu-only"),
		label: "Menu only — no shortcut",
		scope: TEST_SCOPE,
		group: COMMAND_GROUPS.Layout,
		run: () => {},
	});
	useRegisterCommand({
		id: testCommandId("test.disabled"),
		label: "Disabled with shortcut",
		shortcuts: ["Mod+Shift+D"],
		scope: TEST_SCOPE,
		group: COMMAND_GROUPS.Layout,
		enabled: false,
		run: () => {},
	});
	useRegisterCommand({
		id: testCommandId("test.palette-hidden"),
		label: "Hidden from the palette",
		shortcuts: ["Mod+Shift+K"],
		scope: TEST_SCOPE,
		group: COMMAND_GROUPS.Layout,
		hideFrom: ["palette"],
		run: () => {},
	});
	useRegisterCommand({
		id: testCommandId("test.sheet-hidden"),
		label: "Hidden from the sheet",
		shortcuts: ["Mod+Shift+L"],
		scope: TEST_SCOPE,
		group: COMMAND_GROUPS.Layout,
		hideFrom: ["shortcuts"],
		run: () => {},
	});
	return null;
}

function Harness({ children }: { children: React.ReactNode }) {
	return <CommandsProvider>{children}</CommandsProvider>;
}

describe("ShortcutsSheet — shortcut", () => {
	it("opens on ?", async () => {
		render(<ShortcutsSheet scope={catalog.global} />, { wrapper: Harness });
		activateScopes();

		await userEvent.setup().keyboard("{Shift>}?{/Shift}");
		expect(
			await screen.findByPlaceholderText("Search shortcuts"),
		).toBeInTheDocument();
	});
});

// `useRegisterCommand` syncs `enabled` via a dedicated effect, so
// the sheet picks the flip up via the shallow store subscription
// without a remount. Asserts the actionable filter is reactive,
// not just snapshotted at mount.
function ToggleableProbe({ enabled }: { enabled: boolean }) {
	useRegisterCommand({
		id: testCommandId("test.toggleable"),
		label: "Toggleable",
		shortcuts: ["Mod+Shift+T"],
		scope: TEST_SCOPE,
		group: COMMAND_GROUPS.Layout,
		enabled,
		run: () => {},
	});
	return null;
}

function App({ enabled }: { enabled: boolean }) {
	return (
		<>
			<ToggleableProbe enabled={enabled} />
			<ShortcutsSheet scope={catalog.global} />
		</>
	);
}

function ScopedCommand({ scope, label }: { scope: ScopeId; label: string }) {
	useActivateScope({ id: scope });
	useRegisterCommand({
		id: testCommandId(`test.${label}`),
		label,
		shortcuts: [label === "Under" ? "Mod+U" : "Mod+I"],
		scope,
		run: () => {},
	});
	return null;
}

describe("ShortcutsSheet — only actionable shortcuts", () => {
	it("hides commands with no shortcut and commands that are gated off", async () => {
		render(
			<>
				<Probes />
				<ShortcutsSheet scope={catalog.global} />
			</>,
			{ wrapper: Harness },
		);
		activateScopes();
		await openSheet();

		expect(screen.getByText("Has shortcut")).toBeInTheDocument();
		expect(screen.queryByText("Menu only — no shortcut")).toBeNull();
		expect(screen.queryByText("Disabled with shortcut")).toBeNull();
	});

	it("hides the commands that hide from the sheet, and only those", async () => {
		render(
			<>
				<Probes />
				<ShortcutsSheet scope={catalog.global} />
			</>,
			{ wrapper: Harness },
		);
		activateScopes();
		await openSheet();

		expect(screen.getByText("Hidden from the palette")).toBeInTheDocument();
		expect(screen.queryByText("Hidden from the sheet")).toBeNull();
	});

	it("lists every key of a command", async () => {
		render(
			<>
				<Probes />
				<ShortcutsSheet scope={catalog.global} />
			</>,
			{ wrapper: Harness },
		);
		activateScopes();
		await openSheet();

		const row = screen.getByText("Has shortcut").closest("li");
		if (!row) throw new Error("The command has no row.");
		expect(within(row).getByText("or")).toBeInTheDocument();
		expect(row.querySelectorAll("kbd")).toHaveLength(2);
	});

	it("re-includes a previously disabled command once it flips enabled", async () => {
		const { rerender } = render(<App enabled={false} />, { wrapper: Harness });
		activateScopes();
		await openSheet();
		expect(screen.queryByText("Toggleable")).toBeNull();

		rerender(<App enabled={true} />);
		expect(await screen.findByText("Toggleable")).toBeInTheDocument();

		// Search filter still composes with the actionable filter.
		const user = userEvent.setup();
		await user.type(screen.getByPlaceholderText("Search shortcuts"), "nope");
		expect(screen.queryByText("Toggleable")).toBeNull();
	});

	it("lists the commands of the dialog it opens over, not the ones under it", async () => {
		const UNDER = declareScope("test:shortcuts-under", ["under"]);
		const IN = declareScope("test:shortcuts-in", ["in"]);
		render(
			<>
				<ScopedCommand scope={UNDER} label="Under" />
				<Dialog open>
					<DialogContent>
						<DialogTitle>Dialog</DialogTitle>
						<ScopedCommand scope={IN} label="In" />
					</DialogContent>
				</Dialog>
				<ShortcutsSheet scope={catalog.global} />
			</>,
			{ wrapper: Harness },
		);
		await openSheet();

		expect(await screen.findByText("In")).toBeInTheDocument();
		expect(screen.queryByText("Under")).toBeNull();
	});
});

describe("ShortcutsSheet — locale", () => {
	afterEach(() => activateLocale("en"));

	it("renders its heading and group names in the active locale", async () => {
		await activateLocale("fr");
		render(
			<>
				<Probes />
				<ShortcutsSheet scope={catalog.global} />
			</>,
			{ wrapper: Harness },
		);
		activateScopes();
		await openSheet();

		expect(screen.getByText("Raccourcis clavier")).toBeInTheDocument();
		expect(
			screen.getByPlaceholderText("Rechercher des raccourcis"),
		).toBeInTheDocument();
		expect(screen.getByText("Disposition")).toBeInTheDocument();
		expect(screen.getByText("Aide")).toBeInTheDocument();
	});
});
