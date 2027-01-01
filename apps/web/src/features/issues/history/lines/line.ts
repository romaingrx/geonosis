import type { Author, Decision, IssueEvent } from "@geonosis/logic/issues";
import type { StatusStage } from "@geonosis/ui/components/status";
import type { ReactNode } from "react";

type Change = IssueEvent["change"];
type ChangeKind = Change["kind"];
export type RunKind = Extract<Change, { run: string }>["kind"];
export type OtherKind = Exclude<ChangeKind, RunKind>;

/** Mapped over the kinds, so that TypeScript matches a change with its line. */
type ChangeOf<Kind extends ChangeKind> = {
	[One in Kind]: Extract<Change, { kind: One }> & { kind: One };
}[Kind];

export type EventOf<Kind extends ChangeKind> = Omit<IssueEvent, "change"> & {
	change: ChangeOf<Kind>;
};

export interface SentenceProps<Kind extends ChangeKind> {
	change: ChangeOf<Kind>;
	/** The author, as a sentence names them. */
	author: ReactNode;
}

export interface LineProps<Kind extends OtherKind> extends SentenceProps<Kind> {
	at: string;
	by: Author;
	/** The questions of the issue, as they are now. */
	decisions: ReadonlyArray<Decision>;
}

/** What one kind of step says. The line of a run draws it, and folds the steps before it. */
export interface RunStep<Kind extends RunKind> {
	stage: (change: ChangeOf<Kind>) => StatusStage;
	Sentence: (props: SentenceProps<Kind>) => ReactNode;
}
