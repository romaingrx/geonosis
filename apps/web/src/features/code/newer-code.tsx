import type { Decision } from "@geonosis/logic/issues";
import { Alert, AlertDescription, AlertTitle } from "@geonosis/ui/alert";
import { Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

interface NewerCodeProps {
	decisions: ReadonlyArray<Decision>;
	/** The question of this page. Undefined when it waits for nobody any more. */
	shown: Decision | undefined;
}

/** Says that the code of this page is not what a merge waits for now. */
export function NewerCode({ decisions, shown }: NewerCodeProps) {
	const newer = decisions.find(
		({ subject, state, version }) =>
			subject.kind === "merge" &&
			state.kind === "open" &&
			version !== shown?.version,
	);
	if (newer === undefined && shown !== undefined) return null;
	return (
		<Alert size="compact" className="rounded-none border-x-0 border-t-0">
			<AlertTitle>
				<Trans>This code changed meanwhile.</Trans>
			</AlertTitle>
			<AlertDescription>
				{newer === undefined ? (
					<Trans>Nobody has to answer for this version any more.</Trans>
				) : (
					<Link
						from="/issues/$number/changes/$decision"
						params={{ decision: newer.id }}
						className="underline"
					>
						<Trans>Read the new version to answer</Trans>
					</Link>
				)}
			</AlertDescription>
		</Alert>
	);
}
