import type { RunText } from "@geonosis/logic/comments";
import { CommentedWords } from "./commented-words";
import type { IssueComments, ThreadPlace } from "./use-comments";

interface RunTextWordsProps {
	comments: IssueComments;
	source: RunText;
	text: string;
	isMarkdown: boolean;
	place: ThreadPlace;
}

/** A text that a run wrote, in which a person can comment on words. */
export function RunTextWords({
	comments,
	source,
	...shown
}: RunTextWordsProps) {
	return (
		<CommentedWords
			comments={comments}
			source={source}
			target={(quote) => ({
				issue: comments.issue,
				about: { kind: "passage", source, quote },
			})}
			{...shown}
		/>
	);
}
