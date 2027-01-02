import { type MouseEvent, type ReactNode, useId, useRef } from "react";
import { cn } from "../../lib/utils";
import { useNoteTargets } from "./note-targets";
import type { WordsOfNotes } from "./place-notes";
import { NOT_TEXT } from "./selected-quote";

interface NotedWordsProps {
	words: WordsOfNotes;
	/** A link keeps its own click. The marker of the note opens it then. */
	isLink?: boolean;
	children?: ReactNode;
}

/** Words that a note is about, which open it. */
export function NotedWords({
	words: { opens, starts },
	isLink = false,
	children,
}: NotedWordsProps) {
	const { opened, open, putAt } = useNoteTargets();
	const id = useId();
	const control = useRef<HTMLButtonElement>(null);
	// One stop for the keyboard, also when a note has words in several blocks.
	const isButton = !isLink && starts.includes(opens);
	return (
		<mark
			id={id}
			data-slot={isLink ? undefined : "noted-words"}
			ref={(words) => {
				if (!words) return;
				const leave = starts.map((note) =>
					putAt(note, {
						words,
						control: note === opens ? control.current : null,
					}),
				);
				return () => {
					for (const one of leave) one();
				};
			}}
			className={cn(
				"rounded-sm bg-attention/20 text-inherit underline decoration-attention decoration-1 underline-offset-4 has-focus-visible:ring-2 has-focus-visible:ring-ring",
				isLink ? null : "cursor-pointer hover:bg-attention/30",
				opens === opened && "bg-attention/30",
			)}
			{...(!isLink && {
				onClick: ({ detail }: MouseEvent) => {
					// The end of a selection is no press. A key has no `detail`.
					const isSelecting = !document.getSelection()?.isCollapsed;
					if (detail === 0 || !isSelecting) open(opens, control.current);
				},
			})}
		>
			{children}
			{/* For the keyboard. A mark that takes the focus itself ends a
			    selection that starts at its edge. */}
			{isButton && (
				<button
					{...{ [NOT_TEXT]: "" }}
					ref={control}
					type="button"
					aria-labelledby={id}
					aria-haspopup="dialog"
					aria-expanded={opens === opened}
					className="sr-only"
				/>
			)}
		</mark>
	);
}
