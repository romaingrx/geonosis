import { type CommentPart, partKey } from "@geonosis/logic/comments";
import { expect, it } from "vitest";

it("is the same whatever the order of the fields, and another for another part", () => {
	const part: CommentPart = {
		kind: "cover",
		cover: { kind: "criterion", id: "date", revision: 2 },
	};
	const reordered: CommentPart = {
		cover: { revision: 2, id: "date", kind: "criterion" },
		kind: "cover",
	};
	const older: CommentPart = {
		kind: "cover",
		cover: { kind: "criterion", id: "date", revision: 1 },
	};
	expect(partKey(part)).toBe(partKey(reordered));
	expect(partKey(part)).not.toBe(partKey(older));
});
