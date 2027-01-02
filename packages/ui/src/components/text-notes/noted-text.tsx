import { type ReactNode, type RefObject, useRef, useState } from "react";
import { markerTops, type NoteLine } from "./marker-tops";
import { type NotePlace, NoteTargetsContext } from "./note-targets";
import { NoteWindow } from "./note-window";
import type { HiddenNote, Placed, TextNote } from "./place-notes";
import { NOT_TEXT } from "./selected-quote";

/** A text with notes on some of its words. */
export interface AnnotatedTextProps {
	source: string;
	/** The text, which gets the focus when a note goes away. */
	region: RefObject<HTMLDivElement | null>;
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
	region,
	placed: { places, hidden },
	opened,
	onOpenedChange,
	renderHidden,
	children,
}: NotedTextProps) {
	const [lines, setLines] = useState<ReadonlyArray<NoteLine>>([]);
	const tops = markerTops(lines);
	const firstWords = useRef(new Map<string, NotePlace>());
	const opener = useRef<{ note: string; from: HTMLElement | null }>(null);

	/** Finds the lines of the notes, in every commit and when the text gets
	 *  another width. */
	const follow = (layer: HTMLDivElement | null) => {
		if (!layer) return;
		const measure = () => {
			const edge = layer.getBoundingClientRect().top;
			const next = [...firstWords.current].map(([note, { words, control }]) => {
				const line = words.getClientRects()[0] ?? new DOMRect();
				return {
					note,
					middle: line.top + line.height / 2 - edge,
					hasButton: control !== null,
				};
			});
			setLines((now) => (isSame(now, next) ? now : next));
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
	const withoutButton = new Set(
		lines.filter(({ hasButton }) => !hasButton).map(({ note }) => note),
	);
	const wordsOf = (note: string) => firstWords.current.get(note)?.words ?? null;
	const giveFocusBack = (note: string) => {
		// The note that opened in its place has the focus.
		if (opened !== null && opened !== note) return false;
		const control =
			opener.current?.note === note
				? opener.current.from
				: firstWords.current.get(note)?.control;
		if (control?.isConnected) return control;
		// The window would take the first button in the text instead.
		region.current?.focus();
		return false;
	};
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
			<div ref={region} tabIndex={-1} className="relative outline-none">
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
							isOnlyWay={withoutButton.has(note.key)}
							isOpen={note.key === opened}
							onOpen={(marker) => open(note.key, marker)}
							onClose={() => {
								if (note.key === opened) onOpenedChange(null);
							}}
							words={() => wordsOf(note.key)}
							finalFocus={() => giveFocusBack(note.key)}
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

const isSame = (one: ReadonlyArray<NoteLine>, other: ReadonlyArray<NoteLine>) =>
	one.length === other.length &&
	one.every((line, index) => {
		const now = other[index];
		return (
			line.note === now?.note &&
			line.middle === now.middle &&
			line.hasButton === now.hasButton
		);
	});
