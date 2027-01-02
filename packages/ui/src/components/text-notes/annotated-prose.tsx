import { Fragment } from "react";
import { type AnnotatedTextProps, NotedText } from "./noted-text";
import { NotedWords } from "./noted-words";
import { placeNotes, splitText } from "./place-notes";

/** Shows the exact characters of a text, with notes on some of its words. */
export function AnnotatedProse({
	source,
	notes,
	...shown
}: AnnotatedTextProps) {
	const placed = placeNotes(source, notes);
	return (
		<NotedText placed={placed} {...shown}>
			<p className="wrap-break-word whitespace-pre-wrap">
				{splitText(source, 0, placed.places).map(({ start, text, words }) =>
					words ? (
						<NotedWords key={start} words={words}>
							{text}
						</NotedWords>
					) : (
						<Fragment key={start}>{text}</Fragment>
					),
				)}
			</p>
		</NotedText>
	);
}
