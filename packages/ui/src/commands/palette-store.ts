import { create } from "zustand";
import type { PaletteActionsPage } from "./palette-types";
import type { PickerPage } from "./types";

/** The content of one page of the palette. */
export type PalettePage =
	| { kind: "root" }
	| { kind: "picker"; picker: PickerPage }
	| { kind: "actions"; actions: PaletteActionsPage };

/** One page of the palette. */
interface PaletteFrame {
	/**
	 * A new id remounts the frame, so a new stack starts with an empty
	 * search and no highlight.
	 */
	id: number;
	page: PalettePage;
}

interface PaletteState {
	open: boolean;
	/** The root frame first, then the pages pushed on it. */
	frames: ReadonlyArray<PaletteFrame>;
	/** The palette takes the focus before its dialog can read the old one. */
	focusedBefore: Element | null;
}

let lastFrameId = 0;

function frame(page: PalettePage): PaletteFrame {
	lastFrameId += 1;
	return { id: lastFrameId, page };
}

function rootOnly(): PaletteState["frames"] {
	return [frame({ kind: "root" })];
}

export const paletteStore = create<PaletteState>(() => ({
	open: false,
	frames: rootOnly(),
	focusedBefore: null,
}));

// An open resets the frames, not a close: the dialog keeps its content
// while it animates out.
export function togglePalette(): void {
	paletteStore.setState((s) =>
		s.open
			? { open: false }
			: {
					open: true,
					frames: rootOnly(),
					focusedBefore: document.activeElement,
				},
	);
}

export function closePalette(): void {
	paletteStore.setState({ open: false });
}

/** Opens `page` on the open palette, or on the root page of a closed one. */
export function pushPalettePage(
	page: Exclude<PalettePage, { kind: "root" }>,
): void {
	paletteStore.setState((s) => ({
		open: true,
		frames: [...(s.open ? s.frames : rootOnly()), frame(page)],
		focusedBefore: s.open ? s.focusedBefore : document.activeElement,
	}));
}

/** Shows the frame below again, as the user left it. */
export function popPalettePage(): void {
	paletteStore.setState((s) => ({ frames: s.frames.slice(0, -1) }));
}
