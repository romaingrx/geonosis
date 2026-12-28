import type { HotkeyChord } from "@tanstack/react-hotkeys";

/**
 * First step of every navigation chord (`G O`, `G L`, `G P`, …). The
 * catalog writes each chord with this constant, never with a literal
 * `"G"`. A command whose first step is `NAV_PREFIX` belongs to
 * `COMMAND_GROUPS.Navigation`.
 */
export const NAV_PREFIX: HotkeyChord = "G";

/**
 * First step of the chords that open a choice (`O W`, the organization
 * picker), as in Linear.
 */
export const OPEN_PREFIX: HotkeyChord = "O";

/**
 * First step of the chords that open a create form over any page
 * (`N C`, a new contact), as in Linear.
 */
export const NEW_PREFIX: HotkeyChord = "N";
