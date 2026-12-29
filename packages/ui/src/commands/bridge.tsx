import {
	DEFAULT_SEQUENCE_TIMEOUT,
	getHotkeyManager,
	HotkeysProvider,
	parseHotkey,
	type UseHotkeyDefinition,
	useHotkeys,
} from "@tanstack/react-hotkeys";
import { type PropsWithChildren, useSyncExternalStore } from "react";
import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { useEventListener } from "../hooks/use-event-listener";
import {
	controlsThatUseKey,
	targetUsesKey,
	TEXT_FIELDS,
} from "../lib/key-target";
import { chordKey, isSequenceShortcut } from "../lib/shortcut-format";
import { overlayStack } from "../ui/overlay-layer";
import { commandStore, isCommandLive } from "./store";
import type { Command, CommandId } from "./types";

/**
 * Root provider for TSH. Mount once near the top of the app tree. All
 * command hotkeys register against the singleton `HotkeyManager`, so
 * this provider mostly carries default options (platform, etc.).
 */
export function CommandsHotkeysRoot({ children }: PropsWithChildren) {
	useEventListener(window, "keydown", markChordStep, { capture: true });
	return (
		<HotkeysProvider>
			{children}
			<CommandHotkeys />
		</HotkeysProvider>
	);
}

/**
 * Binds the shortcuts of each registered command. The binding of a
 * command re-renders when the command becomes live or not live, so the
 * component that registers the command does not: a list page with many
 * commands stays still when an overlay opens or closes.
 */
function CommandHotkeys() {
	const ids = useStore(
		commandStore,
		useShallow((state) =>
			[...state.commands.values()]
				.filter((command) => (command.shortcuts?.length ?? 0) > 0)
				.map((command) => command.id),
		),
	);
	return ids.map((id) => <RegisteredCommandHotkey key={id} id={id} />);
}

function RegisteredCommandHotkey({ id }: { id: CommandId }) {
	const command = useStore(commandStore, (state) => state.commands.get(id));
	if (command === undefined) return null;
	return <CommandHotkey command={command} />;
}

function CommandHotkey({ command }: { command: Command }) {
	const isLive = useSyncExternalStore(subscribeToLiveness, () =>
		isCommandLive(
			commandStore.getState(),
			overlayStack.getState().layers.at(-1),
			command,
		),
	);
	useCommandHotkey(command, isLive);
	return null;
}

function subscribeToLiveness(onChange: () => void): () => void {
	const unsubscribeCommands = commandStore.subscribe(onChange);
	const unsubscribeOverlays = overlayStack.subscribe(onChange);
	return () => {
		unsubscribeCommands();
		unsubscribeOverlays();
	};
}

/** Keydown events that arrived while a chord waited for its next step. */
const chordSteps = new WeakSet<KeyboardEvent>();

/**
 * TSH keeps a key from a single-key hotkey only when the key continues a
 * chord in progress. Here every key after a chord prefix is a chord step,
 * also the second key of a disabled chord. This capture listener runs
 * before the TSH listeners, so it reads the chord state before TSH
 * changes it.
 */
function markChordStep(event: KeyboardEvent): void {
	const now = Date.now();
	for (const chord of getHotkeyManager().registrations.state.values()) {
		if (chord.kind !== "sequence") continue;
		if (!(chord.options.enabled ?? true) || chord.currentIndex === 0) continue;
		const timeout = chord.options.timeout ?? DEFAULT_SEQUENCE_TIMEOUT;
		if (now - chord.lastKeyTime > timeout) continue;
		chordSteps.add(event);
		return;
	}
}

/**
 * React hook that binds each of a command's shortcuts to its `run`
 * function via TSH's singleton `HotkeyManager`.
 *
 * TSH updates the callbacks on every render, so a keypress always
 * invokes the latest `run`. A single key never fires as a chord step,
 * nor from a focused control that uses the key itself. A chord keeps the
 * TSH rules for focused controls.
 * A held key keeps its default action, so TSH does not prevent it; the
 * dispatch does.
 */
function useCommandHotkey(command: Command, isLive: boolean): void {
	const run = () => void command.run();
	useHotkeys(
		(command.shortcuts ?? []).map((shortcut): UseHotkeyDefinition => {
			if (isSequenceShortcut(shortcut))
				return {
					hotkey: shortcut,
					callback: (event) => {
						event.preventDefault();
						run();
					},
				};
			const inTextField = command.onlyInTextField ?? false;
			const controls = inTextField
				? TEXT_FIELDS
				: controlsThatUseKey(chordKey(shortcut), parseHotkey(shortcut));
			return {
				hotkey: shortcut,
				callback: (event) => {
					// A text editor prevents each Escape, also when it does nothing.
					const isUsed = event.defaultPrevented && !inTextField;
					if (isUsed || chordSteps.has(event)) return;
					if (targetUsesKey(event, controls) !== inTextField) return;
					event.preventDefault();
					// A held Mod+K would open and close its dialog again and again.
					if (event.repeat && (event.metaKey || event.ctrlKey)) return;
					run();
				},
				options: { ignoreInputs: false },
			};
		}),
		{
			enabled: isLive && (command.enabled ?? true),
			preventDefault: false,
			// The catalog and `useCommandAudit` report clashes. TSH would also
			// report a text field and a page that share Escape.
			conflictBehavior: "allow",
			meta: { name: command.label },
		},
	);
}
