import {
	messagesQueryOptions,
	placeMessages,
} from "@geonosis/logic/conversations";
import { toDisplayableError } from "@geonosis/logic/errors";
import {
	isAtWork,
	issueChangeQueryOptions,
	type Run,
} from "@geonosis/logic/issues";
import { Badge } from "@geonosis/ui/badge";
import { Text } from "@geonosis/ui/components/text";
import { UnsavedChangesGuard } from "@geonosis/ui/forms";
import { SectionsSkeleton } from "@geonosis/ui/patterns/loading";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { MoneyValue } from "@geonosis/ui/value";
import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useApiClient } from "../../../use-api-client";
import { dollars } from "../change/dollars";
import { RunWords } from "../change/run-words";
import { harnessName, JOBS } from "../run-labels";
import { ConversationPanel } from "./conversation-panel";
import { MessageForm, useMessageForm } from "./message-form";
import { MessageView } from "./message-view";
import { useRunConversation } from "./use-run-conversation";

interface RunConversationProps {
	issue: number;
	/** The run whose conversation is open. */
	open: string | undefined;
	onClose: () => void;
}

/** The panel with the conversation of a run. Each run that was open stays, so
 *  it keeps what a person unfolded and wrote. */
export function RunConversation({
	issue,
	open,
	onClose,
}: RunConversationProps) {
	const { data } = useQuery(issueChangeQueryOptions(useApiClient(), issue));
	const [opened, setOpened] = useState<readonly string[]>([]);
	if (open !== undefined && !opened.includes(open))
		setOpened([...opened, open]);
	return data?.runs
		.filter(({ id }) => opened.includes(id))
		.map((run) => (
			<OpenConversation
				key={run.id}
				run={run}
				open={run.id === open}
				onClose={onClose}
			/>
		));
}

interface OpenConversationProps {
	run: Run;
	open: boolean;
	onClose: () => void;
}

function OpenConversation({ run, open, onClose }: OpenConversationProps) {
	const { i18n } = useLingui();
	const conversation = useRunConversation(run);
	const { isOver } = conversation;
	const { data } = useQuery(messagesQueryOptions(useApiClient(), run));
	const draft = useMessageForm(run.id);
	const { turns, others } = placeMessages(
		conversation.turns,
		data?.items ?? [],
	);
	return (
		<>
			<UnsavedChangesGuard isDirty={() => draft.isDirty} />
			<ConversationPanel
				open={open}
				onClose={onClose}
				title={i18n._(JOBS[run.job])}
				badge={
					run.agent ? (
						<Badge variant="outline">{harnessName(run.agent.harness)}</Badge>
					) : null
				}
				meta={
					run.cost_micro_usd === null ? null : (
						<Text as="span" size="caption" tone="muted">
							<MoneyValue value={dollars(run.cost_micro_usd)} currency="USD" />
						</Text>
					)
				}
				run={run.id}
				turns={turns}
				result={
					isOver && run.summary?.kind === "shown" ? (
						<RunWords run={run} comments={undefined} place="history" />
					) : undefined
				}
				notice={<Notice run={run} conversation={conversation} />}
				messages={others.map((message) => (
					<MessageView
						key={message.id}
						message={message}
						run={run.id}
						isOver={!isAtWork(run)}
					/>
				))}
				footer={
					// A person keeps the words that came too late.
					data?.can_write || draft.isDirty ? (
						<MessageForm message={draft} />
					) : undefined
				}
			/>
		</>
	);
}

interface NoticeProps {
	run: Run;
	conversation: ReturnType<typeof useRunConversation>;
}

/** Why a person does not see the whole conversation. */
function Notice({
	run,
	conversation: { conversation, error, isLoading, refetch },
}: NoticeProps) {
	if (run.conversation?.state === "hidden")
		return (
			<Note>
				<Trans>Hidden until this issue is closed.</Trans>
			</Note>
		);
	if (error)
		return (
			<QueryError
				error={toDisplayableError(error)}
				onRetry={() => void refetch()}
			/>
		);
	if (isLoading) return <SectionsSkeleton sections={2} />;
	if (conversation?.isCurrent === false)
		return (
			<Note>
				<Trans>Geonosis could not read the newest part yet.</Trans>
			</Note>
		);
	if (isAtWork(run) || conversation?.isComplete) return null;
	if (conversation?.isLoaded === false) return null;
	return (
		<Note>
			{conversation ? (
				<Trans>The end of this conversation is missing.</Trans>
			) : (
				<Trans>Geonosis has nothing of this conversation.</Trans>
			)}
		</Note>
	);
}

const Note = ({ children }: { children: ReactNode }) => (
	<Text as="p" tone="muted">
		{children}
	</Text>
);
