import type { DocumentText } from "@geonosis/logic/comments";
import { CommentedWords } from "./commented-words";
import { EarlierWords, type RenderVersionLink } from "./earlier-words";
import type { Comments } from "./use-comments";

interface DocumentWordsProps {
	comments: Comments;
	/** A null version stands for words that are not saved yet. */
	source: DocumentText & { version: number | null };
	text: string;
	/** The page of a version of the document. */
	renderVersionLink: RenderVersionLink;
}

/** A Markdown text of a document, in which a person can comment on words. A
 *  comment stays when the text changes, also when its words go. */
export function DocumentWords({
	comments,
	source: { version: current, ...source },
	text,
	renderVersionLink,
}: DocumentWordsProps) {
	return (
		<CommentedWords
			comments={comments}
			source={source}
			target={
				current === null
					? null
					: (quote) => ({
							about: {
								kind: "passage",
								source: { ...source, version: current },
								quote,
							},
						})
			}
			text={text}
			isMarkdown
			place="change"
			renderLost={(version) => (
				<EarlierWords version={version} renderVersionLink={renderVersionLink} />
			)}
		/>
	);
}
