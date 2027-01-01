import type { Run } from "@geonosis/logic/issues";
import { MarkdownView } from "@geonosis/ui/components/markdown";
import { textVariants } from "@geonosis/ui/lib/typography";
import { ProseValue } from "@geonosis/ui/value";
import { Trans } from "@lingui/react/macro";

/** What a run said, or that nobody can read it yet. Only a model writes
 *  Markdown: the output of a build or a check keeps its exact characters. */
export function RunWords({
	run: { summary, model_answered: model },
}: {
	run: Pick<Run, "summary" | "model_answered">;
}) {
	if (summary === null) return null;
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
