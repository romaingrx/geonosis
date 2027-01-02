import {
	autoUpdate,
	computePosition,
	flip,
	offset,
	shift,
} from "@floating-ui/dom";
import { type ReactNode, type Ref, useCallback, useState } from "react";
import { useIsMobile } from "../../hooks/use-mobile";
import { FloatingToolbar } from "../floating-toolbar";
import type { TextQuote } from "./quote";
import { NOT_TEXT, type SelectedQuote, selectedQuote } from "./selected-quote";

interface QuotableProps {
	/** Names the toolbar for a screen reader. */
	label: string;
	/** The buttons for the selected words. `clear` ends the selection. Null
	 *  while the text takes no quotes. */
	renderTools: ((quote: TextQuote, clear: () => void) => ReactNode) | null;
	children: ReactNode;
}

/** Shows a toolbar over the words that a person selects in a text. */
export function Quotable({ label, renderTools, children }: QuotableProps) {
	const [selected, setSelected] = useState<SelectedQuote | null>(null);
	const follow: Ref<HTMLDivElement> = useCallback(
		(root: HTMLDivElement | null) => {
			if (!root) return;
			const read = () => setSelected(selectedQuote(root));
			document.addEventListener("selectionchange", read);
			return () => document.removeEventListener("selectionchange", read);
		},
		[],
	);
	return (
		<div ref={follow}>
			{children}
			{selected && renderTools && (
				<FloatingOver range={selected.range}>
					<FloatingToolbar label={label}>
						{renderTools(selected.quote, clearSelection)}
					</FloatingToolbar>
				</FloatingOver>
			)}
		</div>
	);
}

const clearSelection = () => document.getSelection()?.removeAllRanges();

/** Stays in the page after the text, so that the next Tab reaches it. */
function FloatingOver({
	range,
	children,
}: {
	range: Range;
	children: ReactNode;
}) {
	// A phone shows its own menu over the words.
	const placement = useIsMobile() ? "bottom" : "top";
	const float: Ref<HTMLDivElement> = useCallback(
		(element: HTMLDivElement | null) => {
			if (!element) return;
			const words = {
				getBoundingClientRect: () => range.getBoundingClientRect(),
				contextElement: element,
			};
			const place = async () => {
				const { x, y } = await computePosition(words, element, {
					strategy: "fixed",
					placement,
					middleware: [offset(6), flip(), shift({ padding: 8 })],
				});
				element.style.translate = `${x}px ${y}px`;
			};
			return autoUpdate(words, element, () => void place());
		},
		[range, placement],
	);
	return (
		<div
			{...{ [NOT_TEXT]: "" }}
			ref={float}
			className="fixed top-0 left-0 z-10"
		>
			{children}
		</div>
	);
}
