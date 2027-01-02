import type { ScrollAnchor } from "@pierre/diffs";
import type { CodeViewHandle } from "@pierre/diffs/react";
import { type RefObject, useLayoutEffect, useRef } from "react";
import { movedLine } from "./moved-line";
import type { DiffFile } from "./types";

export type View = CodeViewHandle<undefined, undefined>;

interface Seen {
	files: ReadonlyArray<DiffFile>;
	top: ScrollAnchor | undefined;
}

/** Keeps the lines in view where they are when the files change. The library
 *  only does that for other files, because it finds a line by its number, and
 *  not at the very top. */
export function useSteadyLines(
	view: RefObject<View | null>,
	files: ReadonlyArray<DiffFile>,
): void {
	const seen = useRef<Seen>(undefined);
	// oxlint-disable-next-line effects/no-direct-effect -- the library moves its scroller while React draws
	useLayoutEffect(() => {
		const shown = view.current;
		const top = seen.current && topAfter(seen.current, files);
		if (top) shown?.scrollToAnchor(top);
		return () => {
			seen.current = { files, top: shown ? topLine(shown) : undefined };
		};
	}, [view, files]);
}

/** The library gives the header of a file, or only a position, when no line is
 *  at the top. Then it is the first line below. */
export function topLine(view: View): ScrollAnchor | undefined {
	const top = view.captureScrollAnchor();
	const viewer = view.getInstance();
	if (!viewer || !top || top.type === "line") return top;
	const files = viewer.getRenderedItems();
	const first =
		top.type === "item" ? files.findIndex(({ id }) => id === top.id) : 0;
	for (const file of files.slice(Math.max(first, 0))) {
		const line =
			file.type === "diff"
				? file.instance.getNumericScrollAnchor(0)
				: undefined;
		const start = viewer.getTopForItem(file.id);
		if (line && start !== undefined) {
			const viewportOffset = start + line.top - viewer.getScrollTop();
			if (viewportOffset >= viewer.getHeight()) return top;
			return {
				type: "line",
				id: file.id,
				lineNumber: line.lineNumber,
				side: line.side,
				viewportOffset,
			};
		}
	}
	return top;
}

function topAfter(
	{ files, top }: Seen,
	next: ReadonlyArray<DiffFile>,
): ScrollAnchor | undefined {
	const isSame =
		files.length === next.length &&
		files.every((file, at) => file === next[at]);
	if (isSame || top?.type !== "line") return undefined;
	const before = patchOf(files, top.id);
	const after = patchOf(next, top.id);
	if (!before || !after) return undefined;
	const { lineNumber, side = "additions" } = top;
	const moved = movedLine(before, after, { lineNumber, side });
	return moved && { ...top, ...moved };
}

function patchOf(files: ReadonlyArray<DiffFile>, path: string) {
	return files.find((file) => file.path === path)?.patch;
}
