import {
	type CommentPart,
	type PassageSource,
	partKey,
} from "@geonosis/logic/issues";
import { AnnotatedMarkdown } from "@geonosis/ui/components/markdown";
import {
	AnnotatedProse,
	Quotable,
	type TextNote,
} from "@geonosis/ui/components/text-notes";
import { Trans } from "@lingui/react/macro";
import { hashKey } from "@tanstack/react-query";
import { useRef } from "react";
import { FoldButton } from "./fold-button";
import { PartComments } from "./part-comments";
import type { Comments, ThreadPlace } from "./use-comments";
import { useFold } from "./use-fold";

interface CommentedWordsProps {
	comments: Comments;
	source: PassageSource;
	text: string;
	isMarkdown: boolean;
	place: ThreadPlace;
}

/** A text, where a person can comment on the words that they select. */
export function CommentedWords({
	comments,
	source,
	text,
	isMarkdown,
	place,
}: CommentedWordsProps) {
	const words = useRef<HTMLDivElement>(null);
	const sourceKey = hashKey([source]);
	const isHere = ({ about }: { about: CommentPart }) =>
		about.kind === "passage" && hashKey([about.source]) === sourceKey;
	const fold = useFold(
		comments,
		comments.all.filter((one) => isHere(one)),
	);
	const notes = new Map<string, TextNote>();
	for (const { about } of [...fold.shown, ...comments.drafts]) {
		if (about.kind !== "passage" || !isHere({ about })) continue;
		const key = partKey(about);
		notes.set(key, {
			key,
			quote: about.quote,
			content: (
				<PartComments
					comments={comments}
					about={about}
					shown={fold.shown.filter((one) => partKey(one.about) === key)}
					place={place}
					onDone={() => words.current?.focus()}
				/>
			),
		});
	}
	const Text = isMarkdown ? AnnotatedMarkdown : AnnotatedProse;
	return (
		<>
			<Quotable
				action={<Trans>Comment</Trans>}
				onQuote={(quote) => {
					const about: CommentPart = { kind: "passage", source, quote };
					const key = partKey(about);
					if (comments.drafts.some((one) => partKey(one.about) === key)) {
						words.current?.focus();
					} else comments.write({ about, name: quote.exact, text: null });
				}}
			>
				<div ref={words} tabIndex={-1} className="outline-none">
					<Text source={text} notes={[...notes.values()]} />
				</div>
			</Quotable>
			<FoldButton fold={fold} />
		</>
	);
}
