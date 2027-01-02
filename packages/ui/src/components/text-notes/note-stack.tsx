import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import type { TextNote } from "./place-notes";
import { NOT_TEXT } from "./selected-quote";

interface NoteStackProps {
	notes: ReadonlyArray<TextNote>;
	/** Whether their words are not in the text. */
	areLost?: boolean;
}

/** Notes under a part of a text, each with the words that it is about. */
export function NoteStack({ notes, areLost = false }: NoteStackProps) {
	if (notes.length === 0) return null;
	return (
		<div
			{...{ [NOT_TEXT]: "" }}
			className="flex cursor-auto flex-col gap-3 py-2"
		>
			{notes.map(({ key, quote, content, whenLost }) => (
				<div key={key}>
					<q className={cn("line-clamp-2", textVariants({ tone: "muted" }))}>
						{quote.exact}
					</q>
					{areLost ? whenLost : null}
					{content}
				</div>
			))}
		</div>
	);
}
