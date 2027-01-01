import {
	type Decision,
	type PartDifference,
	staleCode,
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
	const stale = staleCode(decisions, shown, code);
	if (stale === null) return null;
	const { reason, waiting } = stale;
	return (
		<Alert size="compact" className="rounded-none border-x-0 border-t-0">
			<AlertTitle>
				{reason === "changed" ? (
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
