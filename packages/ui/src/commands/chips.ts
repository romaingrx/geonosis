import {
	formatShortcutAria,
	formatShortcutChips,
	type ShortcutChips,
} from "../lib/shortcut-format";
import type { Command } from "./types";

/** The `aria-keyshortcuts` value of `command`: each key that is not a chord. */
export function commandToAriaKeyShortcuts(
	command: Command,
): string | undefined {
	const keys = (command.shortcuts ?? [])
		.map((shortcut) => formatShortcutAria(shortcut))
		.filter((key) => key !== null);
	return keys.length > 0 ? keys.join(" ") : undefined;
}

/** The chips of each key of `command`, in order. */
export function commandToChipsList(
	command: Command,
): ReadonlyArray<ShortcutChips> {
	return (command.shortcuts ?? []).map((shortcut) =>
		formatShortcutChips(shortcut),
	);
}

/** The chips of the first key: a surface with room for one key shows it. */
function commandToChips(command: Command): ShortcutChips | null {
	return commandToChipsList(command)[0] ?? null;
}

/**
 * Per-`Command`-reference cache for chip arrays. The registry stores
 * stable `Command` references between mutations, so a cache hit returns
 * the same array reference every time — keeps `useShallow` happy in
 * `useShortcutsByScope` even though chip arrays would otherwise be
 * freshly allocated on every selector run. Auto-cleans via WeakMap when
 * a Command is unregistered and garbage-collected.
 */
const commandChipsCache = new WeakMap<Command, ShortcutChips | null>();

export function getCachedChips(command: Command): ShortcutChips | null {
	const cached = commandChipsCache.get(command);
	if (cached !== undefined) return cached;
	const chips = commandToChips(command);
	commandChipsCache.set(command, chips);
	return chips;
}
