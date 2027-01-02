import { type ReactNode, useRef, useState } from "react";
import { markerTops } from "./marker-tops";
import { type NotePlace, NoteTargetsContext } from "./note-targets";
import { NoteWindow } from "./note-window";
import type { HiddenNote, Placed, TextNote } from "./place-notes";
import { NOT_TEXT } from "./selected-quote";

/** A text with notes on some of its words. */
export interface AnnotatedTextProps {
	source: string;
	notes: ReadonlyArray<TextNote>;
	/** The key of the note that is open. */
	opened: string | null;
	onOpenedChange: (note: string | null) => void;
	/** Stands under the text, for the notes that the text does not show. */
	renderHidden?: (notes: ReadonlyArray<HiddenNote>) => ReactNode;
}

interface NotedTextProps extends Omit<AnnotatedTextProps, "source" | "notes"> {
	placed: Placed;
	/** The text, with `NotedWords` at the places. */
	children: ReactNode;
}

/** Puts the notes of a text beside it, so that they never move its words. */
export function NotedText({
	placed: { places, hidden },
	opened,
	onOpenedChange,
	renderHidden,
	children,
}: NotedTextProps) {
	const [tops, setTops] = useState<ReadonlyMap<string, number>>(new Map());
	const firstWords = useRef(new Map<string, NotePlace>());
	const opener = useRef<{ note: string; from: HTMLElement | null }>(null);

	/** Puts each marker in the line of its words, in every commit and when the
	 *  text gets another width. */
	const follow = (layer: HTMLDivElement | null) => {
		if (!layer) return;
		const measure = () => {
			const edge = layer.getBoundingClientRect().top;
			const lines = [...firstWords.current].map(([note, { words }]) => {
				const line = words.getClientRects()[0] ?? new DOMRect();
				return { note, middle: line.top + line.height / 2 - edge };
			});
			const next = markerTops(lines);
			setTops((now) => (isSame(now, next) ? now : next));
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(layer);
		return () => observer.disconnect();
	};

	const open = (note: string, from: HTMLElement | null) => {
		opener.current = { note, from };
		onOpenedChange(note);
	};
	const wordsOf = (note: string) => firstWords.current.get(note)?.words ?? null;
	const openerOf = (note: string) =>
		opener.current?.note === note
			? opener.current.from
			: (firstWords.current.get(note)?.control ?? null);
	const targets = {
		opened,
		open,
		putAt: (note: string, place: NotePlace) => {
			firstWords.current.set(note, place);
			return () => {
				if (firstWords.current.get(note) === place)
					firstWords.current.delete(note);
			};
		},
	};

	return (
		<>
			<div className="relative">
				<NoteTargetsContext value={targets}>{children}</NoteTargetsContext>
				{/* After the text, whose words React has then put in place. */}
				<div
					{...{ [NOT_TEXT]: "" }}
					ref={follow}
					className="pointer-events-none absolute inset-0"
				>
					{places.map(({ note }) => (
						<NoteWindow
							key={note.key}
							note={note}
							top={tops.get(note.key) ?? 0}
							isOpen={note.key === opened}
							onOpen={(marker) => open(note.key, marker)}
							onClose={() => {
								if (note.key === opened) onOpenedChange(null);
							}}
							words={() => wordsOf(note.key)}
							opener={() => openerOf(note.key)}
						/>
					))}
				</div>
			</div>
			<div {...{ [NOT_TEXT]: "" }} className="cursor-auto">
				{renderHidden?.(hidden)}
			</div>
		</>
	);
}

const isSame = (
	one: ReadonlyMap<string, number>,
	other: ReadonlyMap<string, number>,
) =>
	one.size === other.size &&
	[...one].every(([note, top]) => other.get(note) === top);
