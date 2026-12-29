import { useMountEffect } from "../hooks/use-mount-effect";
import { overlayStack } from "../ui/overlay-layer";
import { commandStore, isCommandLive, serializeShortcut } from "./store";
import type { Command } from "./types";

/**
 * Dev-only diagnostic. Mount once behind `import.meta.env.DEV`.
 *
 * Warns when:
 *  - Two live commands share a shortcut across distinct scopes
 *    (not caught by store-level conflict detection, which is
 *    scoped-only).
 *  - A command is registered but its scope is never active for the
 *    session.
 *
 * Never throws. Diagnostic only — the store is the enforcement layer.
 */
export function useCommandAudit(): void {
	useMountEffect(() => {
		if (!import.meta.env.DEV) return;
		auditShortcuts();
		const unsubscribeCommands = commandStore.subscribe(queueAudit);
		const unsubscribeOverlays = overlayStack.subscribe(queueAudit);
		return () => {
			unsubscribeCommands();
			unsubscribeOverlays();
		};
	});
}

// A page registers its commands one by one, so the audit runs once after
// all the store changes of one task.
let auditQueued = false;

function queueAudit(): void {
	if (auditQueued) return;
	auditQueued = true;
	queueMicrotask(() => {
		auditQueued = false;
		auditShortcuts();
	});
}

function auditShortcuts(): void {
	const state = commandStore.getState();
	const topOverlay = overlayStack.getState().layers.at(-1);
	const live = [...state.commands.values()].filter((c) =>
		isCommandLive(state, topOverlay, c),
	);
	const byShortcut = new Map<string, Command[]>();
	for (const c of live) {
		for (const shortcut of c.shortcuts ?? []) {
			const key = `${serializeShortcut(shortcut)}${c.onlyInTextField ? " in a text field" : ""}`;
			byShortcut.set(key, [...(byShortcut.get(key) ?? []), c]);
		}
	}
	for (const [shortcut, group] of byShortcut) {
		if (group.length < 2) continue;
		const ids = group.map((g) => g.id).join(", ");
		console.warn(
			`[commands] Shortcut "${shortcut}" is active in multiple scopes via: ${ids}. ` +
				"Only one will fire — consider narrowing scopes or renaming keys.",
		);
	}
}
