import type { ReactNode } from "react";
import { findQuote, type TextQuote } from "./quote";

/** Something about some words of a text. */
export interface TextNote {
	key: string;
	quote: TextQuote;
	/** Null for a note that the text does not show, such as a settled one. */
	beside: NoteBeside | null;
}

/** What stands beside the words of a note. */
interface NoteBeside {
	/** Names the note for a screen reader. */
	label: string;
	/** Stands at the edge of the text, in the line of the words. */
	marker: ReactNode;
	/** Opens from the marker and from the words. */
	content: ReactNode;
}

export type ShownNote = TextNote & { beside: NoteBeside };

export interface Place {
	note: ShownNote;
	start: number;
	end: number;
}

/** A note that the text does not show. */
export interface HiddenNote {
	key: string;
	/** Whether its words are not in the text. */
	isLost: boolean;
}

export interface Placed {
	/** In the order of the text. */
	places: ReadonlyArray<Place>;
	hidden: ReadonlyArray<HiddenNote>;
}

export function placeNotes(
	text: string,
	notes: ReadonlyArray<TextNote>,
): Placed {
	const places: Place[] = [];
	const hidden: HiddenNote[] = [];
	for (const { key, quote, beside } of notes) {
		const found = findQuote(text, quote);
		if (found && beside)
			places.push({ note: { key, quote, beside }, ...found });
		else hidden.push({ key, isLost: !found });
	}
	// Of two that start together, the shorter one comes last.
	places.sort((a, b) => a.start - b.start || b.end - a.end);
	return { places, hidden };
}

/** What some words of the text belong to. */
export interface WordsOfNotes {
	/** The note that they lead to: of several, the one that starts last. */
	opens: string;
	/** The notes whose first words these are. */
	starts: ReadonlyArray<string>;
}

export function notesAt(
	start: number,
	end: number,
	places: ReadonlyArray<Place>,
): WordsOfNotes | null {
	const here = places.filter((one) => one.start < end && one.end > start);
	const last = here.at(-1);
	if (!last) return null;
	const starts = here.filter((one) => one.start >= start);
	return { opens: last.note.key, starts: starts.map(({ note }) => note.key) };
}

interface Piece {
	/** Where it starts in the whole text. */
	start: number;
	text: string;
	words: WordsOfNotes | null;
}

/** Splits a part of the text where a note starts or ends. */
export function splitText(
	text: string,
	offset: number,
	places: ReadonlyArray<Place>,
): Piece[] {
	const end = offset + text.length;
	const cuts = places
		.flatMap((place) => [place.start, place.end])
		.filter((cut) => cut > offset && cut < end);
	const starts = [...new Set([offset, ...cuts])].toSorted((a, b) => a - b);
	return starts.map((start, index) => {
		const until = starts[index + 1] ?? end;
		return {
			start,
			text: text.slice(start - offset, until - offset),
			words: notesAt(start, until, places),
		};
	});
}
