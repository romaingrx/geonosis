import type { PlacedTurn } from "@geonosis/logic/conversations";
import { Answer, Conversation } from "@geonosis/ui/components/conversation";
import { IconButton } from "@geonosis/ui/components/icon-button";
import { SidePanel } from "@geonosis/ui/components/side-panel";
import { FoldIcon, UnfoldIcon } from "@geonosis/ui/icons";
import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { TurnView } from "./turn-view";
import { useOpenTurns } from "./use-open-turns";

interface ConversationPanelProps {
	open: boolean;
	onClose: () => void;
	title: ReactNode;
	/** Which agent it is. */
	badge?: ReactNode;
	/** What the run took. */
	meta?: ReactNode;
	run: string;
	turns: ReadonlyArray<PlacedTurn>;
	/** What the run handed in at its end. */
	result?: ReactNode;
	/** Stands after the turns, such as a failure to load more. */
	notice?: ReactNode;
	/** The messages that no turn has yet. */
	messages?: ReactNode;
	/** Where a person writes to the agent. */
	footer?: ReactNode;
}

/** The conversation of one run beside its issue. */
export function ConversationPanel({
	open,
	onClose,
	title,
	badge,
	meta,
	run,
	turns,
	result,
	notice,
	messages,
	footer,
}: ConversationPanelProps) {
	const { t } = useLingui();
	const { isOpen, areAllOpen, toggleAll, setOpen } = useOpenTurns();
	return (
		<SidePanel
			open={open}
			onClose={onClose}
			title={title}
			badge={badge}
			trailing={
				<>
					{meta}
					<IconButton
						label={areAllOpen ? t`Fold all work` : t`Open all work`}
						onClick={toggleAll}
						className="text-muted-foreground hover:text-foreground"
					>
						{areAllOpen ? <FoldIcon /> : <UnfoldIcon />}
					</IconButton>
				</>
			}
		>
			<Conversation
				label={t`Conversation`}
				newestLabel={<Trans>Go to the newest</Trans>}
				footer={footer}
			>
				{turns.map(({ turn, message }) => (
					<TurnView
						key={turn.id}
						run={run}
						turn={turn}
						message={message}
						isOpen={isOpen(turn.id)}
						onOpenChange={(next) => setOpen(turn.id, next)}
					/>
				))}
				{notice}
				{result === undefined ? null : <Answer>{result}</Answer>}
				{messages}
			</Conversation>
		</SidePanel>
	);
}
