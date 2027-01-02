import { hasStarted, isAtWork, type Run } from "@geonosis/logic/issues";
import {
	ActivityDetailRow,
	ActivityDetailText,
} from "@geonosis/ui/components/activity";
import { ChevronRightIcon } from "@geonosis/ui/icons";
import { MoneyValue } from "@geonosis/ui/value";
import { Trans, useLingui } from "@lingui/react/macro";
import type { IssueComments } from "../../comments/embeds";
import { dollars } from "../change/dollars";
import { RunWords } from "../change/run-words";
import { LiveCodeLink } from "../code/live-code-link";
import { ConversationLink } from "../conversation/conversation-link";
import { isReadable } from "../conversation/use-run-conversation";
import { DescriptionVersionLink } from "../description/description-version-link";

/** While the agent works, the line of what it does now leads there. */
const hasConversation = (run: Run) => isReadable(run) && !isAtWork(run);

const hasCode = (run: Run) => run.job === "build" && hasStarted(run);

export const hasDetails = (run: Run) =>
	hasConversation(run) ||
	hasCode(run) ||
	run.summary !== null ||
	run.setup !== null ||
	run.model_answered !== null ||
	run.cost_micro_usd !== null ||
	run.description !== null;

/** What a run said, and what it took. */
export function RunDetails({
	run,
	comments,
}: {
	run: Run;
	comments: IssueComments | undefined;
}) {
	const { t } = useLingui();
	return (
		<>
			{run.summary === null ? null : (
				<ActivityDetailText label={t`What it said`}>
					<RunWords run={run} comments={comments} place="history" />
				</ActivityDetailText>
			)}
			{run.issue !== null && hasCode(run) ? (
				<ActivityDetailText label={t`Code`}>
					<LiveCodeLink issue={run.issue.number} run={run.id}>
						{t`What it changed`}
					</LiveCodeLink>
				</ActivityDetailText>
			) : null}
			{run.setup === null ? null : (
				<ActivityDetailText label={t`Agent`}>
					<Trans>
						{run.setup.agent}, setup version {run.setup.version}
					</Trans>
				</ActivityDetailText>
			)}
			{run.model_answered === null ? null : (
				<ActivityDetailText label={t`Model`}>
					{run.model_answered}
				</ActivityDetailText>
			)}
			{run.cost_micro_usd === null ? null : (
				<ActivityDetailText label={t`Cost`}>
					<MoneyValue value={dollars(run.cost_micro_usd)} currency="USD" />
				</ActivityDetailText>
			)}
			{run.description === null || run.issue === null ? null : (
				<ActivityDetailText label={t`Description it read`}>
					<DescriptionVersionLink
						issue={run.issue.number}
						version={run.description}
					>
						{t`Version ${run.description}`}
					</DescriptionVersionLink>
				</ActivityDetailText>
			)}
			{hasConversation(run) ? (
				<ActivityDetailRow meta={<ChevronRightIcon />}>
					<ConversationLink run={run.id}>
						<Trans>Read the whole conversation</Trans>
					</ConversationLink>
				</ActivityDetailRow>
			) : null}
		</>
	);
}
