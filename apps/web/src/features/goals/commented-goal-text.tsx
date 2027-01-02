import type { Goal } from "@geonosis/logic/goals";
import { type Comments, DocumentWords } from "../comments/embeds";
import { GoalVersionLink } from "./goal-version-link";

interface CommentedGoalTextProps {
	goal: Pick<Goal, "number" | "document" | "edit" | "text">;
	field: "why" | "interface";
	comments: Comments;
}

/** A text of a goal, in which a person can comment on words. */
export function CommentedGoalText({
	goal: { number, document, edit, text },
	field,
	comments,
}: CommentedGoalTextProps) {
	return (
		<DocumentWords
			comments={comments}
			source={{ kind: "document", document, version: edit, field }}
			text={text[field]}
			renderVersionLink={(version, name) => (
				<GoalVersionLink goal={number} version={version}>
					{name}
				</GoalVersionLink>
			)}
		/>
	);
}
