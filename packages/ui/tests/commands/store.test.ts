import {
	DuplicateCommandError,
	ScopeChainError,
	UnknownCommandError,
	UnknownScopeError,
} from "@geonosis/ui/commands/errors";
import {
	activateGlobalScope,
	activateScope,
	commandStore,
	isCommandLive,
	registerCommands,
	runCommand,
	updateCommands,
} from "@geonosis/ui/commands/store";
import {
	resetScopeCatalogForTests,
	type Command,
	declareScope,
} from "@geonosis/ui/commands/types";
import type { OverlayLayer } from "@geonosis/ui/overlay-layer";
import { testCommandId } from "@geonosis/ui/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

const LIST_SCOPE = declareScope("runs:list", ["list"]);

function makeCommand(overrides: Partial<Command> = {}): Command {
	return {
		id: testCommandId("test.cmd"),
		label: "Test command",
		scope: LIST_SCOPE,
		run: () => {},
		...overrides,
	};
}

beforeEach(() => {
	resetScopeCatalogForTests();
	declareScope("runs:list", ["list"]);
});

describe("registerCommands", () => {
	it("adds the command to the store and returns an unregister function", () => {
		const unregister = registerCommands([makeCommand()]);
		expect(commandStore.getState().commands.size).toBe(1);
		unregister();
		expect(commandStore.getState().commands.size).toBe(0);
	});

	it("throws DuplicateCommandError when the same id is registered twice", () => {
		registerCommands([makeCommand()]);
		expect(() => registerCommands([makeCommand()])).toThrow(
			DuplicateCommandError,
		);
	});

	it("throws UnknownScopeError when the scope isn't declared", () => {
		expect(() =>
			registerCommands([makeCommand({ scope: "runs:missing" as never })]),
		).toThrow(UnknownScopeError);
	});
});

describe("activateScope", () => {
	const overlay: OverlayLayer = {
		kind: "sheet",
		parent: null,
		closeOnBack: null,
	};

	it("ref-counts activations so nested mounts don't race on cleanup", () => {
		const d1 = activateScope(LIST_SCOPE);
		const d2 = activateScope(LIST_SCOPE);
		expect(commandStore.getState().activeScopes.get(LIST_SCOPE)).toHaveLength(
			2,
		);
		d1();
		expect(commandStore.getState().activeScopes.has(LIST_SCOPE)).toBe(true);
		d2();
		expect(commandStore.getState().activeScopes.has(LIST_SCOPE)).toBe(false);
	});

	it("throws UnknownScopeError for unknown scope", () => {
		expect(() => activateScope("ghost:scope" as never)).toThrow(
			UnknownScopeError,
		);
	});

	it("accepts a scope whose chain holds the context of an active scope", () => {
		const detail = declareScope("runs:detail", ["detail", "list"]);
		activateScope(LIST_SCOPE);
		expect(() => activateScope(detail)).not.toThrow();
	});

	it("throws ScopeChainError for two scopes of one layer that are not on one chain", () => {
		const issues = declareScope("issues:list", ["issues"]);
		activateScope(LIST_SCOPE);
		expect(() => activateScope(issues)).toThrow(ScopeChainError);
	});

	it("accepts two scopes that are not on one chain in different layers", () => {
		const issues = declareScope("issues:list", ["issues"]);
		activateScope(LIST_SCOPE);
		expect(() => activateScope(issues, overlay)).not.toThrow();
	});

	it("accepts any scope next to the active global scope", () => {
		const global = declareScope("app:global", ["global"]);
		activateGlobalScope(global);
		expect(() => activateScope(LIST_SCOPE)).not.toThrow();
	});

	it("accepts the global scope after another scope", () => {
		const global = declareScope("app:global", ["global"]);
		activateScope(LIST_SCOPE);
		expect(() => activateGlobalScope(global)).not.toThrow();
	});
});

const live = (command: Command, top?: OverlayLayer) =>
	isCommandLive(commandStore.getState(), top, command);

describe("isCommandLive", () => {
	const overlay: OverlayLayer = {
		kind: "sheet",
		parent: null,
		closeOnBack: null,
	};

	it("follows the active scope set", () => {
		const cmd = makeCommand();
		expect(live(cmd)).toBe(false);
		const deactivate = activateScope(LIST_SCOPE);
		expect(live(cmd)).toBe(true);
		deactivate();
		expect(live(cmd)).toBe(false);
	});

	it("hides a scope activated outside the top overlay", () => {
		activateScope(LIST_SCOPE);
		expect(live(makeCommand(), overlay)).toBe(false);
	});

	it("keeps a scope activated inside the top overlay", () => {
		activateScope(LIST_SCOPE, overlay);
		expect(live(makeCommand(), overlay)).toBe(true);
	});

	it("keeps the global scope under a sheet", () => {
		const global = declareScope("app:global", ["global"]);
		activateGlobalScope(global);
		expect(live(makeCommand({ scope: global }), overlay)).toBe(true);
	});

	it("hides a global command that runs only without an overlay", () => {
		const global = declareScope("app:global", ["global"]);
		activateGlobalScope(global);
		const cmd = makeCommand({ scope: global, onlyWithoutOverlay: true });
		expect(live(cmd)).toBe(true);
		expect(live(cmd, overlay)).toBe(false);
	});
});

describe("runCommand", () => {
	it("invokes the registered command's run function", async () => {
		const run = vi.fn();
		registerCommands([makeCommand({ run })]);
		await runCommand(testCommandId("test.cmd"));
		expect(run).toHaveBeenCalledOnce();
	});

	it("throws UnknownCommandError for unregistered ids", () => {
		expect(() => runCommand(testCommandId("nope.missing"))).toThrow(
			UnknownCommandError,
		);
	});

	it("no-ops when the command is disabled — permission gate for palette / button dispatch", async () => {
		const run = vi.fn();
		registerCommands([makeCommand({ run, enabled: false })]);
		await runCommand(testCommandId("test.cmd"));
		expect(run).not.toHaveBeenCalled();
	});

	it("follows live `enabled` updates via updateCommands", async () => {
		const run = vi.fn();
		registerCommands([makeCommand({ run, enabled: true })]);
		updateCommands([[testCommandId("test.cmd"), { enabled: false }]]);
		await runCommand(testCommandId("test.cmd"));
		expect(run).not.toHaveBeenCalled();
		updateCommands([[testCommandId("test.cmd"), { enabled: true }]]);
		await runCommand(testCommandId("test.cmd"));
		expect(run).toHaveBeenCalledOnce();
	});
});

describe("updateCommands", () => {
	it("patches mutable fields on the stored command", () => {
		registerCommands([makeCommand({ enabled: true })]);
		updateCommands([[testCommandId("test.cmd"), { enabled: false }]]);
		expect(
			commandStore.getState().commands.get(testCommandId("test.cmd"))?.enabled,
		).toBe(false);
	});

	it("is a no-op for unregistered ids", () => {
		expect(() =>
			updateCommands([[testCommandId("missing"), { enabled: false }]]),
		).not.toThrow();
	});
});

describe("registerCommands with a batch", () => {
	it("emits one notification on register and one on unregister for a batch", () => {
		const listener = vi.fn();
		const unsubscribe = commandStore.subscribe(listener);
		const batch = Array.from({ length: 17 }, (_, i) =>
			makeCommand({ id: testCommandId(`test.cmd${i}`) }),
		);

		const unregister = registerCommands(batch);
		expect(listener).toHaveBeenCalledTimes(1);
		expect(commandStore.getState().commands.size).toBe(17);

		unregister();
		expect(listener).toHaveBeenCalledTimes(2);
		expect(commandStore.getState().commands.size).toBe(0);
		unsubscribe();
	});

	it("validates the whole batch before mutating the store", () => {
		const first = makeCommand({ id: testCommandId("test.first") });
		expect(() => registerCommands([first, first])).toThrow(
			DuplicateCommandError,
		);
		expect(commandStore.getState().commands.size).toBe(0);
	});
});

describe("updateCommands with a batch", () => {
	it("coalesces multiple patches into one notification and skips no-op updates", () => {
		const ids = [
			testCommandId("test.a"),
			testCommandId("test.b"),
			testCommandId("test.c"),
		];
		registerCommands(ids.map((id) => makeCommand({ id, enabled: true })));

		const listener = vi.fn();
		const unsubscribe = commandStore.subscribe(listener);

		updateCommands(ids.map((id) => [id, { enabled: true }] as const));
		expect(listener).toHaveBeenCalledTimes(0);

		updateCommands(ids.map((id) => [id, { enabled: false }] as const));
		expect(listener).toHaveBeenCalledTimes(1);
		for (const id of ids) {
			expect(commandStore.getState().commands.get(id)?.enabled).toBe(false);
		}
		unsubscribe();
	});
});
