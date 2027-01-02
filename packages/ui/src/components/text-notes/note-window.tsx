import { useRef } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import {
	PopoverSheet,
	PopoverSheetContent,
	PopoverSheetTrigger,
} from "../popover-sheet";
import type { ShownNote } from "./place-notes";
import { NOT_TEXT } from "./selected-quote";

interface NoteWindowProps {
	note: ShownNote;
	/** The place of the marker in the text. */
	top: number;
	/** Whether no words open the note, so that it always needs its marker. */
	isOnlyWay: boolean;
	isOpen: boolean;
	/** Runs for a press on the marker. */
	onOpen: (marker: HTMLElement | null) => void;
	onClose: () => void;
	/** The first words of the note. */
	words: () => HTMLElement | null;
	/** What opened the note, which gets the focus back. */
	opener: () => HTMLElement | null;
}

const isVisible = (element: HTMLElement) => element.getClientRects().length > 0;

/** The marker of a note at the edge of the text, and the window beside it. A
 *  narrow text has only room for a bar, for a note that no words open. */
export function NoteWindow({
	note: {
		quote,
		beside: { label, marker, content },
	},
	top,
	isOnlyWay,
	isOpen,
	onOpen,
	onClose,
	words,
	opener,
}: NoteWindowProps) {
	const button = useRef<HTMLButtonElement>(null);
	const body = useRef<HTMLDivElement>(null);
	return (
		<PopoverSheet
			open={isOpen}
			onOpenChange={(next) => (next ? onOpen(button.current) : onClose())}
		>
			<PopoverSheetTrigger
				render={
					<button
						ref={button}
						type="button"
						aria-label={label}
						className={cn(
							textVariants({ size: "caption", tabular: true }),
							"pointer-events-auto absolute -right-4 h-6 w-6 items-center justify-center rounded-full text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
							"detail-wide:right-auto detail-wide:left-full detail-wide:ml-2 detail-wide:flex detail-wide:w-auto detail-wide:gap-1 detail-wide:border detail-wide:bg-card detail-wide:pr-1.5 detail-wide:pl-0.5 detail-wide:hover:bg-accent detail-wide:aria-expanded:border-attention",
							isOnlyWay ? "flex" : "hidden",
						)}
						style={{ top }}
					/>
				}
			>
				<span className="h-4 w-1 rounded-full bg-attention detail-wide:hidden" />
				<span className="hidden detail-wide:contents">{marker}</span>
			</PopoverSheetTrigger>
			<PopoverSheetContent
				title={label}
				side="right"
				align="start"
				sideOffset={8}
				anchor={() =>
					button.current && isVisible(button.current) ? button.current : words()
				}
				className="p-3"
				initialFocus={body}
				finalFocus={opener}
				sheetFinalFocus={opener}
			>
				<div
					{...{ [NOT_TEXT]: "" }}
					ref={body}
					data-slot="note"
					tabIndex={-1}
					className="flex flex-col gap-3 outline-none max-md:px-2"
				>
					{/* The sheet of a phone covers the words. */}
					<q
						className={cn(
							textVariants({ size: "caption", tone: "muted" }),
							"line-clamp-2 md:hidden",
						)}
					>
						{quote.exact}
					</q>
					{content}
				</div>
			</PopoverSheetContent>
		</PopoverSheet>
	);
}
