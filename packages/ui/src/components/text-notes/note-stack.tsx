import type { TextNote } from "./place-notes";
import { NOT_TEXT } from "./selected-quote";

/** Notes under a part of a text, each with the words that it is about. */
export function NoteStack({ notes }: { notes: ReadonlyArray<TextNote> }) {
	if (notes.length === 0) return null;
	return (
		<div {...{ [NOT_TEXT]: "" }} className="flex flex-col gap-3 py-2">
			{notes.map(({ key, quote, content }) => (
				<div key={key}>
					<q className="line-clamp-2 text-muted-foreground">{quote.exact}</q>
					{content}
				</div>
			))}
		</div>
	);
}
