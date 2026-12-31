import type { Decision, Run } from "@geonosis/logic/issues";
import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Trans } from "@lingui/react/macro";
import { JobName } from "../job-name";
import { RunWords } from "./run-words";

interface AskedRunProps {
	decision: Decision;
	runs: ReadonlyArray<Run>;
}

/** What the run said that a question is about. */
export function AskedRun({ decision: { subject }, runs }: AskedRunProps) {
	if (subject.kind !== "question") return null;
	const run = runs.find(({ id }) => id === subject.run);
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
			<RunWords summary={run.summary} />
		</div>
	);
}
