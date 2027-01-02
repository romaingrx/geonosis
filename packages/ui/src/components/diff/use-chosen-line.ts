import { type KeyboardEvent, type RefObject, useState } from "react";
import { type FileLine, lineAt, lineAtEdge, lineBeside } from "./lines";
import type { LinePlace } from "./rows";
import type { DiffFile } from "./types";
import { topLine, type View } from "./use-steady-lines";

interface ChosenLine extends FileLine {
	isOpen: boolean;
}

const STEPS: Partial<Record<string, 1 | -1>> = { ArrowDown: 1, ArrowUp: -1 };

/** The line that a person chose with the pointer or the keys. */
export function useChosenLine(
	view: RefObject<View | null>,
	files: ReadonlyArray<DiffFile>,
) {
	const [line, setLine] = useState<ChosenLine>();

	/** The keys start at the line at the top, if one is in view. */
	const first = () => {
		const top = view.current ? topLine(view.current) : undefined;
		if (top?.type !== "line") return lineAtEdge(files, 1);
		const { id, side = "additions", lineNumber } = top;
		return lineAt(files, id, { side, lineNumber });
	};
	const move = (step: 1 | -1) => {
		const next = line ? lineBeside(files, line, step) : first();
		if (!next) return;
		setLine({ ...next, isOpen: false });
		const { side, lineNumber } = next.row.place;
		view.current?.scrollTo({
			type: "line",
			id: next.path,
			side,
			lineNumber,
			align: "nearest",
		});
	};
	return {
		line,
		close: () => setLine((last) => last && { ...last, isOpen: false }),
		/** Opens a line, or closes the open one. */
		press: (path: string, place: LinePlace) => {
			const next = lineAt(files, path, place);
			if (!next) return;
			const isSame =
				line?.path === path &&
				line.row.place.side === next.row.place.side &&
				line.row.place.lineNumber === next.row.place.lineNumber;
			setLine({ ...next, isOpen: !(isSame && line.isOpen) });
		},
		/** For the element with the focus that scrolls the lines. */
		onKeyDown: (event: KeyboardEvent) => {
			if (event.altKey || event.ctrlKey || event.metaKey) return;
			const step = STEPS[event.key];
			if (step) {
				move(step);
			} else if (line && (event.key === "Enter" || event.key === " ")) {
				setLine({ ...line, isOpen: !line.isOpen });
			} else {
				return;
			}
			event.preventDefault();
		},
	};
}
