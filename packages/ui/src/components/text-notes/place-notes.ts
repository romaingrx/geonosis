import type { ReactNode } from "react";
import { findQuote, type TextQuote } from "./quote";

/** Something that stands under the words that it is about. */
export interface TextNote {
	key: string;
	quote: TextQuote;
	content: ReactNode;
	/** Shown when the words are not in the text. */
	whenLost?: ReactNode;
}

export interface Place {
	note: TextNote;
	start: number;
	end: number;
}

interface Placed {
	/** In the order of the text. */
	places: ReadonlyArray<Place>;
	/** Those whose words are not in the text. */
	lost: ReadonlyArray<TextNote>;
}

export function placeNotes(
	text: string,
	notes: ReadonlyArray<TextNote>,
): Placed {
	const places: Place[] = [];
	const lost: TextNote[] = [];
	for (const note of notes) {
		const found = findQuote(text, note.quote);
		if (found) places.push({ note, ...found });
		else lost.push(note);
	}
	return { places: places.toSorted((a, b) => a.start - b.start), lost };
}

interface Piece {
	/** Where it starts in the whole text. */
	start: number;
	text: string;
	isNoted: boolean;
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
	return starts.map((start, index) => ({
		start,
		text: text.slice(start - offset, (starts[index + 1] ?? end) - offset),
		isNoted: places.some((place) => place.start <= start && start < place.end),
	}));
}
