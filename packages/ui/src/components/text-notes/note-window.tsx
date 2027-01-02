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
 *  narrow text has no room for a marker, so only its words open the window. */
export function NoteWindow({
	note: {
		quote,
		beside: { label, marker, content },
	},
	top,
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
							"pointer-events-auto absolute left-full ml-2 hidden h-6 items-center gap-1 rounded-full border bg-card pr-1.5 pl-0.5 text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-expanded:border-attention detail-wide:flex",
						)}
						style={{ top }}
					/>
				}
			>
				{marker}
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
