import type { Run } from "@geonosis/logic/issues";
import { Now } from "@geonosis/ui/components/conversation";
import { ChevronRightIcon } from "@geonosis/ui/icons";
import { Trans } from "@lingui/react/macro";
import { ConversationLink } from "./conversation-link";
import { NowLine } from "./turn-view";
import { useRunConversation } from "./use-run-conversation";

/** What the agent of a run does now. It opens the whole conversation. */
export function RunNow({ run }: { run: Run }) {
	const { turns } = useRunConversation(run);
	const turn = turns.at(-1);
	return (
		<ConversationLink run={run.id}>
			<span className="flex min-w-0 items-center gap-2 rounded-lg border bg-card px-3 py-2.5 transition-colors hover:bg-accent in-aria-[current=page]:border-primary">
				<span className="min-w-0 flex-1">
					<Now>
						{turn ? <NowLine steps={turn.steps} /> : <Trans>Working</Trans>}
					</Now>
				</span>
				<ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
			</span>
		</ConversationLink>
	);
}
