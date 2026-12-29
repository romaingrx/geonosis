import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import type { ShortcutChips } from "../lib/shortcut-format";
import { type OverlayLayer, useOverlayLayer } from "../ui/overlay-layer";
import type { Scope } from "./catalog";
import { getCachedChips } from "./chips";
import { CommandMetadataDriftError } from "./errors";
import { DEFAULT_COMMAND_GROUP } from "./groups";
import { usePassiveLayer } from "./passive-scopes";
import {
	activateScope,
	commandStore,
	isCommandLive,
	registerCommands,
	runCommand as runCommandImpl,
	serializeShortcut,
	updateCommands,
} from "./store";
import type {
	Command,
	CommandGroupSection,
	CommandId,
	CommandSpec,
	PickerPage,
	ScopeId,
} from "./types";

/**
 * Declare + bind a command for the lifetime of the caller. See
 * {@link useCommandRegistration}.
 */
export function useRegisterCommand(command: Command): void {
	useCommandRegistration([command]);
}

/**
 * Register specs of the scope's namespace under the scope. The type
 * accepts only the specs of the scope's chain.
 *
 * `specs` must keep the same length across renders. Specs come from a
 * `use*Actions()` hook returning a fixed-key object, so spreading its
 * values satisfies this. Gate a command with `enabled`, not by leaving
 * it out.
 */
export function useRegisterCommands<TContexts extends string>(
	scope: Scope<TContexts>,
	specs: ReadonlyArray<CommandSpec<TContexts>>,
): void {
	for (const spec of specs) {
		if (!spec.id.startsWith(`${scope.namespace}.`)) {
			throw new Error(
				`Command "${spec.id}" is not in the namespace "${scope.namespace}" of scope "${scope.id}".`,
			);
		}
	}
	useCommandRegistration(specs.map((spec) => ({ ...spec, scope: scope.id })));
}

/**
 * Registers `commands` while the caller is mounted, and registers them
 * again when their ids change.
 *
 * `run` and `picker` read the last committed render, so imperative
 * dispatches (menu, palette) always capture current state. `label`,
 * `icon`, `enabled`, and `subject` stay live, so a toggle can name and
 * show its next state. The other fields (shortcuts, scope, group,
 * destructive) keep the value of the registration. Dev builds throw when
 * a later render changes them, so a stale shortcut never serves from the
 * registry.
 *
 * `CommandsHotkeysRoot` binds the shortcuts, so the caller does not
 * re-render when the command becomes live or not live.
 */
function useCommandRegistration(commands: ReadonlyArray<Command>): void {
	const [first] = useState(commands);
	if (import.meta.env.DEV) assertStableMetadata(first, commands);

	// The palette calls `picker` during its render, where an effect event
	// throws, so a ref holds the commands of the last commit.
	const latest = useRef(commands);
	// oxlint-disable-next-line effects/no-direct-effect -- the command store reads this ref outside React.
	useLayoutEffect(() => {
		latest.current = commands;
	});

	const ids = commands.map((command) => command.id).join("\n");
	// oxlint-disable-next-line effects/no-direct-effect -- the command store lives outside React.
	useEffect(() => {
		const current = (index: number): Command => {
			const command = latest.current[index];
			if (!command) throw new Error("A command left the registration.");
			return command;
		};
		const bindLive = (command: Command, index: number): Command => ({
			...command,
			run: () => current(index).run(),
			picker: command.picker && (() => currentPicker(current(index))),
		});
		return registerCommands(latest.current.map(bindLive));
	}, [ids]);

	// A toggle flips, a permission changes, or the peek steps to the next
	// record. The store keeps these fields current, so `runCommand(id)` and
	// the palette read them.
	// oxlint-disable-next-line effects/no-direct-effect -- the command store lives outside React.
	useEffect(() => {
		updateCommands(
			commands.map((command) => [
				command.id,
				{
					label: command.label,
					icon: command.icon,
					enabled: command.enabled,
					subject: command.subject,
				},
			]),
		);
	});
}

function currentPicker(command: Command): PickerPage {
	if (!command.picker)
		throw new Error("A picker command must keep its picker on each render.");
	return command.picker();
}

function serializeShortcuts(shortcuts: Command["shortcuts"]): string {
	return JSON.stringify(
		shortcuts?.map((shortcut) => serializeShortcut(shortcut)),
	);
}

/**
 * Activate a scope while the caller is mounted. Inside an overlay, the
 * scope runs only while that overlay is on top. Inside `PassiveScopes`,
 * the scope stays inactive on the layer of the boundary.
 */
export function useActivateScope({ id }: { readonly id: ScopeId }): void {
	const overlay = useOverlayLayer();
	const passive = useIsPassive();
	// oxlint-disable-next-line effects/no-direct-effect -- the command store lives outside React.
	useEffect(
		() => (passive ? undefined : activateScope(id, overlay)),
		[id, overlay, passive],
	);
}

/**
 * Whether the caller is inside `PassiveScopes` and on its layer. There,
 * the scopes are inactive, so the keys of their commands do not run.
 */
export function useIsPassive(): boolean {
	return usePassiveLayer() === useOverlayLayer();
}

/**
 * Lookup a registered command by id; returns `undefined` if not yet
 * registered. Always-rendered chrome (toolbars, tooltips) paints before
 * the registration effect of a parent runs.
 */
export function useOptionalCommand(id: CommandId): Command | undefined {
	return useStore(commandStore, (s) => s.commands.get(id));
}

/**
 * The commands that run while `topOverlay` is the top overlay. Stable
 * across unrelated mutations.
 */
function useLiveCommands(topOverlay: OverlayLayer | undefined): Command[] {
	return useStore(
		commandStore,
		useShallow((s) => {
			const out: Command[] = [];
			for (const c of s.commands.values()) {
				if (isCommandLive(s, topOverlay, c)) out.push(c);
			}
			return out;
		}),
	);
}

/** Live commands grouped by their `group`. Throws when two groups share an id. */
export function useGroupedCommands(
	topOverlay: OverlayLayer | undefined,
): CommandGroupSection[] {
	const active = useLiveCommands(topOverlay);
	return useMemo(() => {
		const by = new Map<string, CommandGroupSection>();
		for (const c of active) {
			const group = c.group ?? DEFAULT_COMMAND_GROUP;
			const section = by.get(group.id) ?? { group, commands: [] };
			if (section.group !== group) {
				throw new Error(
					`Command "${c.id}" uses a group with the id "${group.id}", which another group already uses. Give each group its own id.`,
				);
			}
			section.commands.push(c);
			by.set(group.id, section);
		}
		return [...by.values()];
	}, [active]);
}

/** Returns an imperative dispatcher. Throws UnknownCommandError on bad id. */
export function useRunCommand(): (id: CommandId) => void {
	return (id) => {
		void runCommandImpl(id);
	};
}

/**
 * Per-step chip array for a registered command — one entry per chord
 * step (or a single entry for non-sequence shortcuts). Drives the
 * `<KbdSequence>` rendering surface uniformly. `null` when the command
 * isn't registered, has no shortcut, or its keys do not run here
 * (`PassiveScopes`).
 */
export function useCommandShortcut(id: CommandId): ShortcutChips | null {
	const command = useStore(commandStore, (s) => s.commands.get(id));
	const passive = useIsPassive();
	if (!command || passive) return null;
	return getCachedChips(command);
}

/**
 * Every registered command's shortcut in a given scope, keyed by id.
 * Lets a feature render "all shortcuts currently bound here" without
 * naming each id — the map auto-reflects the registry, so adding a new
 * command in that scope surfaces its chip without touching this hook.
 *
 * Pairs with the pattern of registering every menu action as a single
 * entry in the scope: the menu reads `shortcuts[action.id]` and stays
 * in sync with whatever commands got registered.
 */
export function useShortcutsByScope({
	id,
}: {
	readonly id: ScopeId;
}): Record<CommandId, ShortcutChips | null> {
	return useStore(
		commandStore,
		useShallow((s) => {
			const out: Record<CommandId, ShortcutChips | null> = {};
			for (const c of s.commands.values()) {
				if (c.scope !== id) continue;
				out[c.id] = getCachedChips(c);
			}
			return out;
		}),
	);
}

/**
 * The fields that keep the value of the registration. `label`, `icon`,
 * `enabled`, `subject`, `run`, and `picker` stay live (see
 * {@link useCommandRegistration}).
 */
const STABLE_COMMAND_FIELDS = [
	"scope",
	"group",
	"destructive",
] as const satisfies readonly (keyof Command)[];

/**
 * Throws {@link CommandMetadataDriftError} when a render changes a field
 * that keeps the value of the registration. The shortcuts compare by
 * content, so a caller can build a new array on each render.
 */
function assertStableMetadata(
	first: ReadonlyArray<Command>,
	commands: ReadonlyArray<Command>,
): void {
	if (first.length !== commands.length) {
		throw new Error(
			`The number of registered commands changed from ${first.length} to ${commands.length}. Gate a command with \`enabled\`, not by leaving it out.`,
		);
	}
	for (const [index, command] of commands.entries()) {
		const before = first[index];
		// A new id registers again, with its own metadata.
		if (before?.id !== command.id) continue;
		if (
			serializeShortcuts(before.shortcuts) !==
			serializeShortcuts(command.shortcuts)
		) {
			throw new CommandMetadataDriftError(command.id, "shortcuts");
		}
		for (const field of STABLE_COMMAND_FIELDS) {
			if (!Object.is(before[field], command[field])) {
				throw new CommandMetadataDriftError(command.id, field);
			}
		}
	}
}
