import { Fragment } from "react";
import { NoteStack } from "./note-stack";
import { NotedWords } from "./noted-words";
import { placeNotes, splitText, type TextNote } from "./place-notes";

interface AnnotatedProseProps {
	source: string;
	notes: ReadonlyArray<TextNote>;
}

/** Shows the exact characters of a text, with notes on some of its words. */
export function AnnotatedProse({ source, notes }: AnnotatedProseProps) {
	const { places, lost } = placeNotes(source, notes);
	return (
		<>
			<p className="wrap-break-word whitespace-pre-wrap">
				{splitText(source, 0, places).map(({ start, text, isNoted }) =>
					isNoted ? (
						<NotedWords key={start}>{text}</NotedWords>
					) : (
						<Fragment key={start}>{text}</Fragment>
					),
				)}
			</p>
			<NoteStack notes={places.map(({ note }) => note)} />
			<NoteStack notes={lost} areLost />
		</>
	);
}
