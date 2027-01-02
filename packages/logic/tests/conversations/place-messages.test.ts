import { expect, it } from "vitest";
import { type Message, placeMessages, turnsOf } from "../../src/conversations";
import { atifRecords } from "../../src/testing";

const message = (id: string): Message => ({
	id,
	run: "1",
	text: "Leave powers out",
	by: "ada",
	at: "2027-01-01T19:38:00Z",
	read: null,
});

it("puts a message at the turn that it started, and keeps the others in order", () => {
	const run = atifRecords();
	const turns = turnsOf(
		[run.message("Fold constants"), run.message("Leave powers out")],
		false,
	);

	const placed = placeMessages(turns, [
		message("b"),
		message("main-2"),
		message("a"),
	]);

	expect(placed.turns.map(({ message: found }) => found?.id)).toEqual([
		undefined,
		"main-2",
	]);
	expect(placed.others.map(({ id }) => id)).toEqual(["b", "a"]);
});
