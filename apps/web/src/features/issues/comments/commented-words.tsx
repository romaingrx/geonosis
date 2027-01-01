import type { CommentPart } from "@geonosis/logic/issues";
import { AnnotatedMarkdown } from "@geonosis/ui/components/markdown";
import {
	AnnotatedProse,
	Quotable,
	type TextNote,
} from "@geonosis/ui/components/text-notes";
import { Trans } from "@lingui/react/macro";
import { useRef } from "react";
import { PartComments } from "./part-comments";
import { partKey } from "./part-key";
import type { Comments } from "./use-comments";

interface CommentedWordsProps {
	comments: Comments;
	run: string;
	text: string;
	isMarkdown: boolean;
}

/** What a run said, where a person can comment on the words that they select. */
export function CommentedWords({
	comments,
	run,
	text,
	isMarkdown,
}: CommentedWordsProps) {
	const words = useRef<HTMLDivElement>(null);
	const notes = new Map<string, TextNote>();
	for (const { about } of [...comments.open, ...comments.drafts]) {
		if (about.kind !== "run_passage" || about.run !== run) continue;
		const key = partKey(about);
		notes.set(key, {
			key,
			quote: about.quote,
			content: (
				<PartComments
					comments={comments}
					about={about}
					onDone={() => words.current?.focus()}
				/>
			),
		});
	}
	const Text = isMarkdown ? AnnotatedMarkdown : AnnotatedProse;
	return (
		<Quotable
			action={<Trans>Comment</Trans>}
			onQuote={(quote) => {
				const about: CommentPart = { kind: "run_passage", run, quote };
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
	);
}
