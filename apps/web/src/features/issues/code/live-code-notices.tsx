import {
	type ChangeDetails,
	isOver,
	openMergeOf,
	type Run,
} from "@geonosis/logic/issues";
import type { LiveCode } from "@geonosis/logic/runs";
import { Alert, AlertDescription, AlertTitle } from "@geonosis/ui/alert";
import { Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

interface LiveCodeNoticesProps {
	issue: number;
	change: ChangeDetails;
	run: Run;
	code: LiveCode;
}

/** What a person must know about the code below. */
export function LiveCodeNotices({
	issue,
	change,
	run,
	code,
}: LiveCodeNoticesProps) {
	const isEnded = isOver(run);
	const merge = openMergeOf(run, change);
	const isOld = !code.isCurrent && code.files.length > 0;
	if (!isEnded && !isOld) return null;
	return (
		<Alert size="compact" className="rounded-none border-x-0 border-t-0">
			<AlertTitle>
				{isEnded ? (
					<Trans>This is the last state of this run.</Trans>
				) : (
					<Trans>This code may be older than what the agent has now.</Trans>
				)}
			</AlertTitle>
			{isEnded && isOld ? (
				<AlertDescription>
					<Trans>Its last changes may be missing here.</Trans>
				</AlertDescription>
			) : null}
			{merge === undefined ? null : (
				<AlertDescription>
					<Link
						to="/issues/$number/code/$decision"
						params={{ number: issue, decision: merge.id }}
						className="underline"
					>
						<Trans>Answer if this code may land</Trans>
					</Link>
				</AlertDescription>
			)}
		</Alert>
	);
}
