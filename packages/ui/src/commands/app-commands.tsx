"use client";

import { type ReactNode, useEffect } from "react";
import { BlurInputCommand } from "./blur-input-command";
import type { Scope } from "./catalog";
import { CommandAuditMount } from "./command-audit-mount";
import { CommandPalette } from "./command-palette";
import { CommandsProvider } from "./components";
import type { PaletteRecords } from "./palette-types";
import { ShortcutsSheet } from "./shortcuts-sheet";
import { activateGlobalScope } from "./store";
import type { GlobalContext } from "./types";

interface AppCommandsProps {
	/**
	 * The always-active scope (a.k.a. "global"). Chrome commands the
	 * provider owns (Escape-to-blur, shortcuts sheet) register here so
	 * they're reachable anywhere inside the app shell, also under an
	 * open overlay.
	 */
	globalScope: Scope<GlobalContext>;
	/** Shortcuts sheet on `?`. Default `true`. */
	shortcutsSheet?: boolean;
	/**
	 * The `Mod+K` palette. Defaults to on, without record rows. Pass
	 * `false` to disable, or the records to search them.
	 */
	palette?: false | PaletteRecords;
	/** Register Escape → blur focused input. Default `true`. */
	blurInput?: boolean;
	/**
	 * Mount the command audit probe. `useCommandAudit` is already a
	 * no-op outside dev, so enabling in production is harmless.
	 * Default `true`.
	 */
	audit?: boolean;
	children: ReactNode;
}

/**
 * One-stop provider for the command layer. Wraps `<CommandsProvider>`
 * with the default chrome — the palette, the shortcuts sheet,
 * Escape-to-blur, and the audit probe — and lets consumers opt out of
 * each piece.
 *
 * The app-specific scopes + command registrations still live in the
 * consumer; this only owns chrome that's common to every app.
 */
export function AppCommands({
	globalScope,
	shortcutsSheet = true,
	palette,
	blurInput = true,
	audit = true,
	children,
}: AppCommandsProps) {
	return (
		<CommandsProvider>
			<ActivateGlobalScope scope={globalScope} />
			{blurInput && <BlurInputCommand scope={globalScope} />}
			{audit && <CommandAuditMount />}
			{palette !== false && (
				<CommandPalette scope={globalScope} records={palette} />
			)}
			{shortcutsSheet && <ShortcutsSheet scope={globalScope} />}
			{children}
		</CommandsProvider>
	);
}

/** Headless: keeps `globalScope` active for the provider's lifetime. */
function ActivateGlobalScope({ scope }: { scope: Scope<GlobalContext> }) {
	// oxlint-disable-next-line effects/no-direct-effect -- the command store lives outside React.
	useEffect(() => activateGlobalScope(scope.id), [scope.id]);
	return null;
}
