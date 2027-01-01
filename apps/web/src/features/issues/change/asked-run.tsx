import type { Decision, Run } from "@geonosis/logic/issues";
import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Trans } from "@lingui/react/macro";
import type { Comments } from "../comments/use-comments";
import { JobName } from "../job-name";
import { askedRunOf } from "./asked-run-of";
import { RunWords } from "./run-words";

interface AskedRunProps {
	decision: Decision;
	runs: ReadonlyArray<Run>;
	comments: Comments;
}

/** What the run said that a question is about. */
export function AskedRun({ decision, runs, comments }: AskedRunProps) {
	const run = askedRunOf(decision, runs);
	if (!run?.summary) return null;
	return (
		<div
			className={cn(
				textVariants({ size: "body", leading: "prose" }),
				"flex flex-col gap-1 px-3 pt-1 pb-2 sm:pl-7.5",
			)}
		>
			<span className={textVariants({ size: "caption", tone: "muted" })}>
				<Trans>
					<JobName job={run.job} /> said
				</Trans>
			</span>
			<RunWords run={run} comments={comments} />
		</div>
	);
}
