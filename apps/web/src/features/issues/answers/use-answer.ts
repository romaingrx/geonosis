import type { NewAnswer } from "@geonosis/api/types";
import type { Comment } from "@geonosis/logic/comments";
import { answerDecisionMutation, type Decision } from "@geonosis/logic/issues";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApiClient } from "../../../use-api-client";

export interface AnswerProps {
	issue: number;
	decision: Decision;
	draft: string | null;
	comments: ReadonlyArray<Comment>;
	onKeep: (words: string | null) => void;
	onDrop: () => void;
}

type Said = Omit<NewAnswer, "version">;

/** Keeps what a person wrote when the answer did not arrive. */
export function useAnswer(
	{
		issue,
		decision: { id, version },
		onKeep,
		onDrop,
	}: Omit<AnswerProps, "comments" | "draft">,
	writtenIn: (said: Said) => string | null,
) {
	const client = useApiClient();
	const { mutate, error, isPending, isSuccess } = useMutation({
		...answerDecisionMutation(client, useQueryClient(), issue),
		onSuccess: onDrop,
		onError: (_, { answer }) => onKeep(writtenIn(answer)),
	});
	const send = (said: Said) =>
		mutate({ decision: id, answer: { version, ...said } });
	return { send, error, isSent: isPending || isSuccess };
}
