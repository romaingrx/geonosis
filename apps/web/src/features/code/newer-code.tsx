import type { Decision, PartDifference } from "@geonosis/logic/issues";
import { Alert, AlertDescription, AlertTitle } from "@geonosis/ui/alert";
import { Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { codeOf } from "../issues/change/code-of";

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
	const waiting = decisions.find(
		({ subject, state }) => subject.kind === "merge" && state.kind === "open",
	);
	const isNewer =
		waiting !== undefined &&
		commitsOf(codeOf(waiting.subject)) !== commitsOf(code);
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
						from="/issues/$number/changes/$decision"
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

const commitsOf = (code: ReadonlyArray<PartDifference>) =>
	code.map(({ repo, base, head }) => `${repo} ${base} ${head}`).join("\n");
