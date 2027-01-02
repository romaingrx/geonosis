import {
	type CommentPart,
	type CommentTarget,
	type DocumentText,
	type RunSource,
	partKey,
	textKey,
} from "@geonosis/logic/comments";
import { AnnotatedMarkdown } from "@geonosis/ui/components/markdown";
import {
	AnnotatedProse,
	Quotable,
	type TextNote,
	type TextQuote,
} from "@geonosis/ui/components/text-notes";
import { Trans } from "@lingui/react/macro";
import { type ReactNode, useRef } from "react";
import { FoldButton } from "./fold-button";
import { PartComments } from "./part-comments";
import type { Comments, ThreadPlace } from "./use-comments";
import { useFold } from "./use-fold";

interface CommentedWordsProps {
	comments: Comments;
	source: RunSource | DocumentText;
	/** What a comment on these words is about. Null while they take none. */
	target: ((quote: TextQuote) => CommentTarget) | null;
	text: string;
	isMarkdown: boolean;
	place: ThreadPlace;
	/** Says in which version the words of a comment were, when they are gone. */
	renderLost?: (version: number) => ReactNode;
}

/** A text, where a person can comment on the words that they select. */
export function CommentedWords({
	comments,
	source,
	target,
	text,
	isMarkdown,
	place,
	renderLost,
}: CommentedWordsProps) {
	const region = useRef<HTMLDivElement>(null);
	const key = textKey(source);
	const isHere = ({ about }: { about: CommentPart }) =>
		about.kind === "passage" && textKey(about.source) === key;
	const fold = useFold(
		comments,
		comments.all.filter((one) => isHere(one)),
	);
	const notes = new Map<string, TextNote>();
	for (const { about } of [...fold.shown, ...comments.drafts]) {
		if (about.kind !== "passage" || !isHere({ about })) continue;
		const part = partKey(about);
		notes.set(part, {
			key: part,
			quote: about.quote,
			whenLost:
				about.source.kind === "document"
					? renderLost?.(about.source.version)
					: undefined,
			content: (
				<PartComments
					comments={comments}
					about={about}
					shown={fold.shown.filter((one) => partKey(one.about) === part)}
					place={place}
					onDone={() => region.current?.focus()}
				/>
			),
		});
	}
	const Text = isMarkdown ? AnnotatedMarkdown : AnnotatedProse;
	return (
		<>
			<Quotable
				action={<Trans>Comment</Trans>}
				onQuote={
					target &&
					((quote) => {
						const words = target(quote);
						const part = partKey(words.about);
						if (comments.drafts.some((one) => partKey(one.about) === part)) {
							region.current?.focus();
						} else comments.write({ ...words, name: quote.exact, text: null });
					})
				}
			>
				<div ref={region} tabIndex={-1} className="outline-none">
					<Text source={text} notes={[...notes.values()]} />
				</div>
			</Quotable>
			<FoldButton fold={fold} />
		</>
	);
}
