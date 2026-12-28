import { create } from "zustand";
import type { Shortcut } from "../lib/shortcut-format";
import type { OverlayKind, OverlayLayer } from "../ui/overlay-layer";
// Every module that reads `import.meta.env` imports this one. The import
// gives that typing to packages that type-check without Vite.
// oxlint-disable-next-line import/no-empty-named-blocks, unicorn/require-module-specifiers -- loads the ambient types
import type {} from "./env";
import {
	DuplicateCommandError,
	ScopeChainError,
	UnknownCommandError,
	UnknownScopeError,
} from "./errors";
import {
	type Command,
	type CommandId,
	type ScopeId,
	scopeChain,
} from "./types";

interface CommandStoreState {
	/** Registered commands keyed by id. Immutable per mutation so selectors re-run. */
	commands: Map<CommandId, Command>;
	/**
	 * One entry for each activation, so several components can activate
	 * the same scope. The entry is the overlay that holds the activating
	 * component, or `null` outside every overlay.
	 */
	activeScopes: Map<ScopeId, ReadonlyArray<OverlayLayer | null>>;
	/** Its commands run under most overlays (`GLOBAL_COMMANDS_RUN_OVER`). */
	globalScope: ScopeId | undefined;
}

export const commandStore = create<CommandStoreState>(() => ({
	commands: new Map(),
	activeScopes: new Map(),
	globalScope: undefined,
}));

function validateCommands(
	existing: ReadonlyMap<CommandId, Command>,
	commands: ReadonlyArray<Command>,
): void {
	const seen = new Set<CommandId>();
	for (const command of commands) {
		if (scopeChain(command.scope) === undefined) {
			throw new UnknownScopeError(command.scope);
		}
		if (existing.has(command.id) || seen.has(command.id)) {
			throw new DuplicateCommandError(command.id);
		}
		seen.add(command.id);
	}
}

/**
 * Register a batch of commands in one store update. Throws for a duplicate
 * id or an unknown scope before mutating the store.
 *
 * Returns one unregister function that removes the whole batch in one update.
 */
export function registerCommands(commands: ReadonlyArray<Command>): () => void {
	if (commands.length === 0) return () => {};
	validateCommands(commandStore.getState().commands, commands);

	commandStore.setState((s) => {
		const next = new Map(s.commands);
		for (const command of commands) {
			next.set(command.id, command);
		}
		return { commands: next };
	});

	const ids = commands.map((command) => command.id);
	return () => {
		commandStore.setState((s) => {
			let changed = false;
			const next = new Map(s.commands);
			for (const id of ids) {
				if (next.delete(id)) changed = true;
			}
			return changed ? { commands: next } : s;
		});
	};
}

/**
 * Activate a scope inside `overlay`, or outside every overlay. Returns
 * the deactivate function, which removes this activation only.
 */
export function activateScope(
	scope: ScopeId,
	overlay: OverlayLayer | null = null,
): () => void {
	const chain = scopeChain(scope);
	if (chain === undefined) throw new UnknownScopeError(scope);
	if (import.meta.env.DEV) assertOneChain(scope, chain, overlay);

	commandStore.setState((s) => {
		const next = new Map(s.activeScopes);
		next.set(scope, [...(next.get(scope) ?? []), overlay]);
		return { activeScopes: next };
	});

	return () => {
		commandStore.setState((s) => {
			const next = new Map(s.activeScopes);
			const overlays = [...(next.get(scope) ?? [])];
			overlays.splice(overlays.indexOf(overlay), 1);
			if (overlays.length === 0) next.delete(scope);
			else next.set(scope, overlays);
			return { activeScopes: next };
		});
	};
}

/**
 * The catalog checks the keys of each chain, so the active scopes of one
 * layer must lie on one chain: of two scopes, one extends the other.
 */
function assertOneChain(
	scope: ScopeId,
	chain: ReadonlyArray<string>,
	overlay: OverlayLayer | null,
): void {
	const { activeScopes, globalScope } = commandStore.getState();
	if (scope === globalScope) return;
	for (const [other, overlays] of activeScopes) {
		if (other === scope || other === globalScope) continue;
		if (!overlays.includes(overlay)) continue;
		const otherChain = scopeChain(other) ?? [];
		const nested =
			chain.includes(otherChain[0] ?? "") !==
			otherChain.includes(chain[0] ?? "");
		if (!nested) throw new ScopeChainError(scope, other);
	}
}

/** Activate `scope`. Its commands run under most overlays. */
export function activateGlobalScope(scope: ScopeId): () => void {
	commandStore.setState({ globalScope: scope });
	const deactivate = activateScope(scope);
	return () => {
		commandStore.setState({ globalScope: undefined });
		deactivate();
	};
}

/**
 * Whether the global commands run while an overlay of this kind is on
 * top. An alert dialog waits for a decision about the record under it,
 * so a global shortcut must not move the page away from that record.
 */
const GLOBAL_COMMANDS_RUN_OVER: Record<OverlayKind, boolean> = {
	"alert-dialog": false,
	dialog: true,
	drawer: true,
	menu: true,
	popover: true,
	select: true,
	sheet: true,
};

/**
 * A command runs when its scope is active and no overlay hides it. With
 * an open overlay, the scopes activated inside the top overlay run, and
 * so does the global scope if the overlay kind lets it.
 */
export function isCommandLive(
	state: CommandStoreState,
	topOverlay: OverlayLayer | undefined,
	command: Command,
): boolean {
	const overlays = state.activeScopes.get(command.scope);
	if (overlays === undefined) return false;
	if (topOverlay === undefined) return true;
	if (command.onlyWithoutOverlay) return false;
	if (command.scope === state.globalScope) {
		return GLOBAL_COMMANDS_RUN_OVER[topOverlay.kind];
	}
	return overlays.includes(topOverlay);
}

/**
 * Dispatch a command by id. Throws `UnknownCommandError` if the id is
 * not registered — fail-loudly so typos surface in tests and dev.
 *
 * Silently no-ops when the command is currently `enabled: false`
 * (permission gate). The hotkey path is already gated upstream via
 * TSH's `enabled` option, and the palette lists only the enabled
 * commands; this closes the `<CommandButton>` / `<CommandMenuItem>` /
 * arbitrary-imperative-dispatch paths so a single permission flip
 * protects every invocation surface.
 */
export function runCommand(id: CommandId): void | Promise<void> {
	const command = commandStore.getState().commands.get(id);
	if (!command) throw new UnknownCommandError(id);
	if (command.enabled === false) return;
	return command.run();
}

function hasCommandChanged(
	existing: Command,
	patch: Partial<Command>,
): boolean {
	return Object.entries(patch).some(
		([key, value]) => !Object.is(Reflect.get(existing, key), value),
	);
}

/**
 * Update mutable fields on a batch of already-registered commands in one
 * store update. No-ops (without notifying subscribers) when no field changed.
 */
export function updateCommands(
	patches: ReadonlyArray<readonly [CommandId, Partial<Command>]>,
): void {
	if (patches.length === 0) return;
	commandStore.setState((s) => {
		let next: Map<CommandId, Command> | undefined;
		for (const [id, patch] of patches) {
			const existing = (next ?? s.commands).get(id);
			if (!existing || !hasCommandChanged(existing, patch)) continue;
			next ??= new Map(s.commands);
			next.set(id, { ...existing, ...patch });
		}
		return next ? { commands: next } : s;
	});
}

export function serializeShortcut(shortcut: Shortcut): string {
	if (typeof shortcut === "string") return shortcut;
	// Sequences serialize order-preserving: `["G","L"]` ≠ `["L","G"]`
	// (and ≠ `"L"` because the JSON encoding starts with `[`).
	if (Array.isArray(shortcut)) return JSON.stringify(shortcut);
	return JSON.stringify(shortcut, Object.keys(shortcut).toSorted());
}
