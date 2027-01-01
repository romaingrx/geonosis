import type { RunSummary } from "@geonosis/logic/issues";
import { MarkdownView } from "@geonosis/ui/components/markdown";
import { textVariants } from "@geonosis/ui/lib/typography";
import { Trans } from "@lingui/react/macro";

/** What a run said, or that nobody can read it yet. */
export function RunWords({ summary }: { summary: RunSummary }) {
	if (summary.kind === "shown") return <MarkdownView source={summary.text} />;
	return (
		<p className={textVariants({ tone: "muted" })}>
			<Trans>Hidden until this issue is closed.</Trans>
		</p>
	);
}
