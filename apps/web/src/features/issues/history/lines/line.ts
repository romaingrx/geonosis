import type { Author, IssueEvent } from "@geonosis/logic/issues";
import type { ReactNode } from "react";

type Change = IssueEvent["change"];
export type ChangeKind = Change["kind"];

/** Mapped over the kinds, so that TypeScript matches a change with its line. */
export type ChangeOf<Kind extends ChangeKind = ChangeKind> = {
	[One in Kind]: Extract<Change, { kind: One }> & { kind: One };
}[Kind];

export interface LineProps<Kind extends ChangeKind> {
	change: ChangeOf<Kind>;
	at: string;
	by: Author;
	/** The author, as a sentence names them. */
	author: ReactNode;
	/** The lines of the same run before this one. */
	steps: ReactNode;
}
