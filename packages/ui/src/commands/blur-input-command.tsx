"use client";

import { type Scope, scopeCommand } from "./catalog";
import { GEONOSIS_COMMANDS } from "./chrome-commands";
import { useRegisterCommand } from "./hooks";
import type { GlobalContext } from "./types";

export interface BlurInputCommandProps {
	/** The global scope, where the command registers. */
	scope: Scope<GlobalContext>;
}

/**
 * Registers Escape → blur-focused-input. Headless; renders `null`.
 *
 * TSH's default `ignoreInputs` is false for Escape, so the command
 * fires from inside inputs. A dialog or popover handles Escape in the
 * key handler of its popup, which runs before TSH's `document`
 * listener, so Escape-to-close runs before this handler.
 */
export function BlurInputCommand({ scope }: BlurInputCommandProps) {
	useRegisterCommand(
		scopeCommand(scope, GEONOSIS_COMMANDS.blurInput, {
			run: () => {
				const el = document.activeElement;
				if (!(el instanceof HTMLElement)) return;
				if (isFocusableField(el)) el.blur();
			},
		}),
	);
	return null;
}

function isFocusableField(el: HTMLElement): boolean {
	if (el.isContentEditable) return true;
	const tag = el.tagName;
	return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}
