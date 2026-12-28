"use client";

import { useStore } from "zustand";
import { lazySurface } from "../components/lazy-surface";
import { type Scope, scopeCommand } from "./catalog";
import { chromeCommandId, GEONOSIS_COMMANDS } from "./chrome-commands";
import { useRegisterCommand } from "./hooks";
import { paletteStore, togglePalette } from "./palette-store";
import type { PaletteRecords } from "./palette-types";
import type { CommandId, GlobalContext } from "./types";

/** Command id owned by `<CommandPalette>`, for a trigger such as a sidebar row. */
export const PALETTE_COMMAND_ID: CommandId = chromeCommandId("palette");

export interface CommandPaletteProps {
	/** The global scope, where the open command registers. */
	scope: Scope<GlobalContext>;
	/** Omit for a palette of commands only. */
	records?: PaletteRecords;
}

const PaletteDialog = lazySurface(() =>
	import("./palette-dialog").then((m) => m.PaletteDialog),
);

/**
 * The `Mod+K` palette. The shortcut registers at once, and the
 * dialog loads later.
 */
export function CommandPalette({ scope, records }: CommandPaletteProps) {
	useRegisterCommand(
		scopeCommand(scope, GEONOSIS_COMMANDS.palette, { run: togglePalette }),
	);

	const open = useStore(paletteStore, (s) => s.open);
	return <PaletteDialog open={open} records={records} />;
}
