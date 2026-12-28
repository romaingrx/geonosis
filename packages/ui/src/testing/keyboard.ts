import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { isModMeta } from "../lib/shortcut-format";

/**
 * The key that the hotkeys read as `Mod` on this platform. In an open
 * palette, a press with the other modifier types the key into the search.
 */
export function modKey(): "Meta" | "Control" {
	return isModMeta() ? "Meta" : "Control";
}

/** Presses `Mod+K` and returns the command palette that opens. */
export async function openCommandPalette(
	user: UserEvent,
): Promise<HTMLElement> {
	const mod = modKey();
	await user.keyboard(`{${mod}>}k{/${mod}}`);
	return screen.findByRole("dialog");
}
