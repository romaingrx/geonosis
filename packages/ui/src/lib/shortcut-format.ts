import {
	formatForDisplay,
	type HotkeySequence,
	isHotkeySequence,
	parseHotkey,
	type RegisterableHotkeyChord,
} from "@tanstack/hotkeys";

/** A single keypress (`"Mod+K"`) or a chord (`["G", "L"]`). */
export type Shortcut = RegisterableHotkeyChord | HotkeySequence;

/** One display chip per chord step (`["⌘K"]`, `["G", "L"]`); `<KbdSequence>` renders it. */
export type ShortcutChips = readonly string[];

/** Whether `Mod` stands for Meta on this platform (a Mac), not Control. */
export function isModMeta(): boolean {
	return parseHotkey("Mod+K").meta;
}

/** Platform-aware chips (`"⌘K"` on Mac, `"Ctrl+K"` elsewhere). */
export function formatShortcutChips(shortcut: Shortcut): ShortcutChips {
	if (isSequenceShortcut(shortcut))
		return shortcut.map((step) => formatForDisplay(step));
	return [formatForDisplay(shortcut)];
}

/**
 * The `aria-keyshortcuts` value of a single keypress (`"Meta+K"` on Mac,
 * `"Control+K"` elsewhere). `null` for a chord: the attribute has no
 * syntax for a sequence of keys.
 */
export function formatShortcutAria(shortcut: Shortcut): string | null {
	if (isSequenceShortcut(shortcut)) return null;
	return stepId(shortcut);
}

/**
 * One id for each step, the same for every spelling of a key: `"Mod+K"`
 * and `{ mod: true, key: "K" }` give the same id.
 */
export function shortcutStepIds(shortcut: Shortcut): string[] {
	return isSequenceShortcut(shortcut)
		? shortcut.map((step) => stepId(step))
		: [stepId(shortcut)];
}

function stepId(step: RegisterableHotkeyChord): string {
	const { modifiers } = parseHotkey(step);
	const key = chordKey(step);
	// The object form keeps the case of a letter key; TSH matches either.
	return [...modifiers, key.length === 1 ? key.toUpperCase() : key].join("+");
}

/** The logical key of a chord. Commands do not bind physical key codes. */
export function chordKey(chord: RegisterableHotkeyChord): string {
	const { key } = parseHotkey(chord);
	if (key === undefined)
		throw new Error(
			`Shortcut ${JSON.stringify(chord)} binds a physical key code`,
		);
	return key;
}

export function isSequenceShortcut(
	shortcut: Shortcut,
): shortcut is HotkeySequence {
	return isHotkeySequence(shortcut);
}
