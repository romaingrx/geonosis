import type { Client } from "@geonosis/api/client";
import type { NewAnswer } from "@geonosis/api/types";
import { answerDecisionMutation, type Decision } from "@geonosis/logic/issues";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export interface AnswerProps {
	client: Client;
	issue: number;
	decision: Decision;
	draft: string | null;
	onKeep: (words: string | null) => void;
	onDrop: () => void;
}

type Said = Omit<NewAnswer, "version">;

/** Keeps what a person wrote when the answer did not arrive. */
export function useAnswer(
	{
		client,
		issue,
		decision: { id, version },
		onKeep,
		onDrop,
	}: Omit<AnswerProps, "draft">,
	writtenIn: (said: Said) => string | null,
) {
	const { mutate, error, isPending, isSuccess } = useMutation({
		...answerDecisionMutation(client, useQueryClient(), issue),
		onError: (_, { answer }) => onKeep(writtenIn(answer)),
	});
	const send = (said: Said) => {
		onDrop();
		mutate({ decision: id, answer: { version, ...said } });
	};
	return { send, error, isSent: isPending || isSuccess };
}
