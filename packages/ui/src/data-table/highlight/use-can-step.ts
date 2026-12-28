import { useLayoutEffect, useState } from "react";
import type { HighlightCursor, HighlightStep } from "./highlight-cursor";

type CanStep = Readonly<Record<HighlightStep, boolean>>;

const NO_STEP: CanStep = { next: false, previous: false };

/**
 * Whether `cursor.step` from the item `from` reaches another item, in
 * each direction. It reads the rendered items, as the step does: a row
 * of a closed group is no target. It reads them again when the list
 * renders other rows, or when a group opens or closes.
 */
export function useCanStep(
	cursor: HighlightCursor,
	from: string | undefined,
): CanStep {
	const [canStep, setCanStep] = useState<CanStep>(NO_STEP);
	const { containerRef, step } = cursor;

	// oxlint-disable-next-line effects/no-direct-effect -- observes the rendered rows of the list container
	useLayoutEffect(() => {
		const read = () => {
			const reaches = (direction: HighlightStep) => {
				const target = step(from, direction);
				return target !== undefined && target !== from;
			};
			const next = from !== undefined && reaches("next");
			const previous = from !== undefined && reaches("previous");
			setCanStep((current) =>
				current.next === next && current.previous === previous
					? current
					: { next, previous },
			);
		};
		read();
		const container = containerRef.current;
		if (from === undefined || container === null) return;
		// A group opens or closes without a render of the list's owner.
		const observer = new MutationObserver(read);
		observer.observe(container, {
			subtree: true,
			childList: true,
			attributeFilter: ["hidden"],
		});
		return () => observer.disconnect();
	}, [containerRef, step, from]);

	return canStep;
}
