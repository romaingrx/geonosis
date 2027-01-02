import type { DocumentText } from "@geonosis/logic/comments";
import { Text } from "@geonosis/ui/components/text";
import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { CommentedWords } from "./commented-words";
import type { Comments } from "./use-comments";

interface DocumentWordsProps {
	comments: Comments;
	/** A null version stands for words that are not saved yet. */
	source: DocumentText & { version: number | null };
	text: string;
	/** The page of a version of the document. */
	renderVersionLink: (version: number, label: ReactNode) => ReactNode;
}

/** A Markdown text of a document, in which a person can comment on words. A
 *  comment stays when the text changes, also when its words go. */
export function DocumentWords({
	comments,
	source: { version: current, ...source },
	text,
	renderVersionLink,
}: DocumentWordsProps) {
	const { t } = useLingui();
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
			renderLost={(version) => {
				const link = renderVersionLink(
					version,
					<span className="underline">{t`version ${version}`}</span>,
				);
				return (
					<Text as="p" size="caption" tone="muted">
						<Trans>These words were in {link}.</Trans>
					</Text>
				);
			}}
		/>
	);
}
