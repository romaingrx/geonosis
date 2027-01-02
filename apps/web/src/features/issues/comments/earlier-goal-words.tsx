import type { CommentPart } from "@geonosis/logic/comments";
import type { Goal } from "@geonosis/logic/goals";
import { EarlierWords } from "../../comments/embeds";
import { GoalVersionLink } from "../../goals/embeds";

interface EarlierGoalWordsProps {
	about: CommentPart;
	goal: Pick<Goal, "number" | "edit">;
}

/** Says so when a comment is on words of an earlier version of the goal. */
export function EarlierGoalWords({ about, goal }: EarlierGoalWordsProps) {
	if (about.kind !== "passage" || about.source.kind !== "document") return null;
	const { version } = about.source;
	if (version === goal.edit) return null;
	return (
		<EarlierWords
			version={version}
			renderVersionLink={(number, name) => (
				<GoalVersionLink goal={goal.number} version={number}>
					{name}
				</GoalVersionLink>
			)}
		/>
	);
}
