import type { IssueState } from "@geonosis/logic/issues";
import { ActivityEvent } from "@geonosis/ui/components/activity";
import { StatusGlyph } from "@geonosis/ui/components/status";
import type { ReactNode } from "react";
import { ISSUE_STATES } from "../../issue-state";

interface StateLineProps {
	/** The state that the issue is in now. */
	to: IssueState;
	at: string;
	children: ReactNode;
}

export function StateLine({ to, at, children }: StateLineProps) {
	const { stage } = ISSUE_STATES[to];
	return (
		<ActivityEvent bullet={<StatusGlyph stage={stage} decorative />} time={at}>
			{children}
		</ActivityEvent>
	);
}
