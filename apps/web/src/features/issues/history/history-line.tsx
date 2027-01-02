import type { Decision } from "@geonosis/logic/issues";
import type { ReactNode } from "react";
import { AuthorName } from "./author-name";
import { AdvancedLine } from "./lines/advanced";
import { AnsweredLine } from "./lines/answered";
import { AskedLine } from "./lines/asked";
import { CommentReopenedLine } from "./lines/comment-reopened";
import { CommentRepliedLine } from "./lines/comment-replied";
import { CommentResolvedLine } from "./lines/comment-resolved";
import { CommentedLine } from "./lines/commented";
import { CreatedLine } from "./lines/created";
import { DroppedLine } from "./lines/dropped";
import type { EventOf, LineProps, OtherKind } from "./lines/line";
import { PlannedLine } from "./lines/planned";
import { QuestionReassignedLine } from "./lines/question-reassigned";
import { ReassignedLine } from "./lines/reassigned";
import { SetBackLine } from "./lines/set-back";
import { SetupMovedLine } from "./lines/setup-moved";
import { WentBackLine } from "./lines/went-back";

type Line<Kind extends OtherKind> = (props: LineProps<Kind>) => ReactNode;

/** A new kind is a file in `lines/` and an entry here, or in the steps of a run. */
const LINES: {
	readonly [Kind in OtherKind]: Line<Kind>;
} = {
	created: CreatedLine,
	advanced: AdvancedLine,
	went_back: WentBackLine,
	set_back: SetBackLine,
	reassigned: ReassignedLine,
	setup_moved: SetupMovedLine,
	dropped: DroppedLine,
	planned: PlannedLine,
	asked: AskedLine,
	question_reassigned: QuestionReassignedLine,
	answered: AnsweredLine,
	commented: CommentedLine,
	comment_replied: CommentRepliedLine,
	comment_resolved: CommentResolvedLine,
	comment_reopened: CommentReopenedLine,
};

/** One event on the timeline that is not a step of a run. */
export function HistoryLine<Kind extends OtherKind>({
	event: { change, at, by },
	decisions,
}: {
	event: EventOf<Kind>;
	decisions: ReadonlyArray<Decision>;
}) {
	const Line: Line<Kind> = LINES[change.kind];
	return (
		<Line
			change={change}
			at={at}
			by={by}
			decisions={decisions}
			author={<AuthorName author={by} />}
		/>
	);
}
