import type { Message } from "@geonosis/api/types";
import type { Turn } from "./turns";

/** A turn with the message that started it, as its person wrote it. */
export interface PlacedTurn {
	turn: Turn;
	/** Undefined for the first turn. */
	message: Message | undefined;
}

/** Puts each message where the agent read it. The others have no place yet. */
export function placeMessages(
	turns: ReadonlyArray<Turn>,
	messages: ReadonlyArray<Message>,
): { turns: ReadonlyArray<PlacedTurn>; others: ReadonlyArray<Message> } {
	const waiting = new Map(messages.map((message) => [message.id, message]));
	const placed = turns.map((turn) => {
		const message = waiting.get(turn.id);
		waiting.delete(turn.id);
		return { turn, message };
	});
	return { turns: placed, others: [...waiting.values()] };
}
