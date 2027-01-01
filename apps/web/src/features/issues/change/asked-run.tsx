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
	const run = askedRun(subject, runs);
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
			<RunWords run={run} />
		</div>
	);
}

function askedRun(subject: Decision["subject"], runs: ReadonlyArray<Run>) {
	if (subject.kind === "question") {
		return runs.find(({ id }) => id === subject.asker.run);
	}
	if (subject.kind === "map_change") {
		return runs.findLast(
			({ job, status }) => job === "plan" && status === "passed",
		);
	}
	return undefined;
}
