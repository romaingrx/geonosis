import type { IssueEvent } from "@geonosis/logic/issues";
import type { ReactNode } from "react";
import { AuthorName } from "./author-name";
import { AdvancedLine } from "./lines/advanced";
import { AnsweredLine } from "./lines/answered";
import { AskedLine } from "./lines/asked";
import { CreatedLine } from "./lines/created";
import { DroppedLine } from "./lines/dropped";
import type { ChangeKind, ChangeOf, LineProps } from "./lines/line";
import { PlannedLine } from "./lines/planned";
import { QuestionReassignedLine } from "./lines/question-reassigned";
import { ReassignedLine } from "./lines/reassigned";
import { RunAskedLine } from "./lines/run-asked";
import { RunEndedLine } from "./lines/run-ended";
import { RunRenewedLine } from "./lines/run-renewed";
import { RunStartedLine } from "./lines/run-started";
import { WentBackLine } from "./lines/went-back";

type Line<Kind extends ChangeKind> = (props: LineProps<Kind>) => ReactNode;

/** The line of each kind of change. A new kind is a file in `lines/` and an entry here. */
const LINES: {
	readonly [Kind in ChangeKind]: Line<Kind>;
} = {
	created: CreatedLine,
	advanced: AdvancedLine,
	went_back: WentBackLine,
	reassigned: ReassignedLine,
	dropped: DroppedLine,
	planned: PlannedLine,
	run_asked: RunAskedLine,
	run_started: RunStartedLine,
	run_renewed: RunRenewedLine,
	run_ended: RunEndedLine,
	asked: AskedLine,
	question_reassigned: QuestionReassignedLine,
	answered: AnsweredLine,
};

interface HistoryLineProps<Kind extends ChangeKind> {
	event: Omit<IssueEvent, "change"> & { change: ChangeOf<Kind> };
	/** The events of the same run before it, from new to old. */
	earlier?: ReadonlyArray<IssueEvent>;
}

/** One event on the timeline. */
export function HistoryLine<Kind extends ChangeKind>({
	event: { change, at, by },
	earlier,
}: HistoryLineProps<Kind>) {
	const Line: Line<Kind> = LINES[change.kind];
	const steps = earlier?.length
		? earlier.map((step) => <HistoryLine key={step.id} event={step} />)
		: null;
	return (
		<Line
			change={change}
			at={at}
			by={by}
			author={<AuthorName author={by} />}
			steps={steps}
		/>
	);
}
