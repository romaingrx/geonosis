import {
	autoUpdate,
	computePosition,
	flip,
	offset,
	shift,
} from "@floating-ui/dom";
import { type ReactNode, type Ref, useCallback, useState } from "react";
import { Button } from "../../ui/button";
import type { TextQuote } from "./quote";
import { NOT_TEXT, type SelectedQuote, selectedQuote } from "./selected-quote";

interface QuotableProps {
	/** Says what happens with the selected words. */
	action: ReactNode;
	/** Null while the text takes no quotes. */
	onQuote: ((quote: TextQuote) => void) | null;
	children: ReactNode;
}

/** Shows a button next to the words that a person selects in a text. */
export function Quotable({ action, onQuote, children }: QuotableProps) {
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
			{selected && onQuote && (
				<FloatingNextTo range={selected.range}>
					<Button
						variant="outline"
						size="sm"
						className="shadow-float"
						// A press would end the selection before the click.
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => {
							document.getSelection()?.removeAllRanges();
							onQuote(selected.quote);
						}}
					>
						{action}
					</Button>
				</FloatingNextTo>
			)}
		</div>
	);
}

/** Stays in the page after the text, so that the next Tab reaches it. */
function FloatingNextTo({
	range,
	children,
}: {
	range: Range;
	children: ReactNode;
}) {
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
					placement: "bottom-end",
					middleware: [offset(6), flip(), shift({ padding: 8 })],
				});
				element.style.translate = `${x}px ${y}px`;
			};
			return autoUpdate(words, element, () => void place());
		},
		[range],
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
