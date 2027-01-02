import type { Run } from "@geonosis/logic/issues";
import { MarkdownView } from "@geonosis/ui/components/markdown";
import { textVariants } from "@geonosis/ui/lib/typography";
import { ProseValue } from "@geonosis/ui/value";
import { Trans } from "@lingui/react/macro";
import {
	CommentedWords,
	type IssueComments,
	type ThreadPlace,
} from "../../comments/embeds";

/** What a run said, or that nobody can read it yet. Only a model writes
 *  Markdown: the output of a build or a check keeps its exact characters. */
export function RunWords({
	run: { id, summary, model_answered: model },
	comments,
	place,
}: {
	run: Pick<Run, "id" | "summary" | "model_answered">;
	/** Undefined where nobody can comment. */
	comments: IssueComments | undefined;
	place: ThreadPlace;
}) {
	if (summary === null) return null;
	const source = { kind: "run", run: id } as const;
	if (summary.kind === "shown" && summary.can_be_quoted && comments)
		return (
			<CommentedWords
				comments={comments}
				source={source}
				target={(quote) => ({
					issue: comments.issue,
					about: { kind: "passage", source, quote },
				})}
				text={summary.text}
				isMarkdown={model !== null}
				place={place}
			/>
		);
	if (summary.kind === "shown")
		return model === null ? (
			<ProseValue text={summary.text} />
		) : (
			<MarkdownView source={summary.text} />
		);
	return (
		<p className={textVariants({ tone: "muted" })}>
			<Trans>Hidden until this issue is closed.</Trans>
		</p>
	);
}
