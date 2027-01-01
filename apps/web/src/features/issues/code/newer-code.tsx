import {
	codeOf,
	type Decision,
	isSameCode,
	openMerge,
	type PartDifference,
} from "@geonosis/logic/issues";
import { Alert, AlertDescription, AlertTitle } from "@geonosis/ui/alert";
import { Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

interface NewerCodeProps {
	decisions: ReadonlyArray<Decision>;
	/** The question of this page. It is gone when it needs no answer any more. */
	shown: Decision["id"];
	/** The code of this page. */
	code: ReadonlyArray<PartDifference>;
}

/** Says when a merge does not wait for an answer on this page. */
export function NewerCode({ decisions, shown, code }: NewerCodeProps) {
	const question = decisions.find(({ id }) => id === shown);
	if (question?.state.kind === "open") return null;
	const waiting = openMerge(decisions);
	const isNewer =
		waiting !== undefined && !isSameCode(codeOf(waiting.subject), code);
	if (question !== undefined && !isNewer) return null;
	return (
		<Alert size="compact" className="rounded-none border-x-0 border-t-0">
			<AlertTitle>
				{isNewer ? (
					<Trans>This code changed meanwhile.</Trans>
				) : (
					<Trans>This question needs no answer any more.</Trans>
				)}
			</AlertTitle>
			{waiting === undefined ? null : (
				<AlertDescription>
					<Link
						from="/issues/$number/code/$decision"
						params={{ decision: waiting.id }}
						className="underline"
					>
						<Trans>Open the question that waits now</Trans>
					</Link>
				</AlertDescription>
			)}
		</Alert>
	);
}
