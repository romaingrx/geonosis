import type { Message as MessageData } from "@geonosis/logic/conversations";
import { Message } from "@geonosis/ui/components/conversation";
import { PersonAvatar, personInitials } from "@geonosis/ui/components/person";
import { Time } from "@geonosis/ui/components/timezone";
import { Trans } from "@lingui/react/macro";

interface MessageViewProps {
	message: MessageData;
	/** The run whose conversation this is. */
	run: string;
	/** The run ended, so its agent reads nothing any more. */
	isOver?: boolean;
}

/** What a person wrote to the agent, and if the agent read it. */
export const MessageView = ({
	message,
	run,
	isOver = false,
}: MessageViewProps) => (
	<Message
		mark={<PersonAvatar initials={personInitials(message.by)} />}
		author={message.by}
		meta={<Receipt message={message} run={run} isOver={isOver} />}
	>
		{message.text}
	</Message>
);

function Receipt({
	message: { read },
	run,
	isOver,
}: Required<MessageViewProps>) {
	if (read === null)
		return isOver ? (
			<Trans>not read</Trans>
		) : (
			<Trans>sent, read after this step</Trans>
		);
	const time = <Time date={read.at} format="clock" />;
	return read.run === run ? (
		<Trans>read {time}</Trans>
	) : (
		<Trans>read by the next run {time}</Trans>
	);
}
