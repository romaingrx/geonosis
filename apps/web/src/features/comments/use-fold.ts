import type { Comment } from "@geonosis/logic/comments";
import { useState } from "react";
import type { Comments } from "./use-comments";

export interface Fold {
	shown: ReadonlyArray<Comment>;
	/** How many comments are resolved. */
	resolved: number;
	isUnfolded: boolean;
	toggle: () => void;
}

/** Folds the resolved comments of one place, except those that a person replies to. */
export function useFold(
	{ replies }: Comments,
	place: ReadonlyArray<Comment>,
): Fold {
	const [isUnfolded, setIsUnfolded] = useState(false);
	const canFold = ({ id, resolved }: Comment) =>
		Boolean(resolved) && !replies.has(id);
	return {
		shown: isUnfolded ? place : place.filter((one) => !canFold(one)),
		resolved: place.filter((one) => canFold(one)).length,
		isUnfolded,
		toggle: () => setIsUnfolded((current) => !current),
	};
}
