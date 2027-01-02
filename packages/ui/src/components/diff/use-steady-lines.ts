import type { ScrollAnchor } from "@pierre/diffs";
import type { CodeViewHandle } from "@pierre/diffs/react";
import { type RefObject, useLayoutEffect, useRef } from "react";
import { movedLine } from "./moved-line";
import type { DiffFile } from "./types";

interface Seen {
	files: ReadonlyArray<DiffFile>;
	top: ScrollAnchor | undefined;
}

/** Keeps the lines in view where they are when their own file changes. The
 *  library finds a line by its number, so it only does that for other files. */
export function useSteadyLines(
	view: RefObject<CodeViewHandle<undefined, undefined> | null>,
	files: ReadonlyArray<DiffFile>,
): void {
	const seen = useRef<Seen>(undefined);
	// oxlint-disable-next-line effects/no-direct-effect -- the library moves its scroller while React draws
	useLayoutEffect(() => {
		const shown = view.current;
		const top = seen.current && topAfter(seen.current, files);
		if (top) shown?.scrollToAnchor(top);
		return () => {
			seen.current = { files, top: shown?.captureScrollAnchor() };
		};
	}, [view, files]);
}

function topAfter(
	{ files, top }: Seen,
	next: ReadonlyArray<DiffFile>,
): ScrollAnchor | undefined {
	if (top?.type !== "line") return undefined;
	const before = patchOf(files, top.id);
	const after = patchOf(next, top.id);
	if (!before || !after || before === after) return undefined;
	const { lineNumber, side = "additions" } = top;
	const moved = movedLine(before, after, { lineNumber, side });
	return moved && { ...top, ...moved };
}

function patchOf(files: ReadonlyArray<DiffFile>, path: string) {
	return files.find((file) => file.path === path)?.patch;
}
