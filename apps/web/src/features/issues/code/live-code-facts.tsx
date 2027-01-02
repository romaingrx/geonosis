import {
	type ChangeDetails,
	isOver,
	openMergeOf,
	type Run,
} from "@geonosis/logic/issues";
import type { LiveCode } from "@geonosis/logic/runs";
import { inlineLinkClass } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { MetaRow } from "@geonosis/ui/patterns/meta-row";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

interface LiveCodeFactsProps {
	issue: number;
	change: ChangeDetails;
	run: Run;
	code: LiveCode;
}

/** What a person must know about the code below. It stays in one line, so that
 *  the code does not move when this changes. */
export function LiveCodeFacts({
	issue,
	change,
	run,
	code,
}: LiveCodeFactsProps) {
	const { t } = useLingui();
	const merge = openMergeOf(run, change);
	const state = isOver(run)
		? code.isCurrent
			? t`The run has ended, this is its last state`
			: t`The run has ended, its last changes may be missing`
		: code.isCurrent
			? t`The agent is at work`
			: t`This may be older than what the agent has now`;
	return (
		<MetaRow>
			{code.files[0]?.repo}
			<output>{state}</output>
			{merge && (
				<Link
					to="/issues/$number/code/$decision"
					params={{ number: issue, decision: merge.id }}
					className={cn(inlineLinkClass, "touch-hit-area relative underline")}
				>
					{t`Answer if this code may land`}
				</Link>
			)}
		</MetaRow>
	);
}
