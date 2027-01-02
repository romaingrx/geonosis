import { ActivityEvent } from "@geonosis/ui/components/activity";
import { StatusGlyph } from "@geonosis/ui/components/status";
import type { ReactNode } from "react";

interface StateLineProps {
	at: string;
	children: ReactNode;
}

/** A move of the issue, which is over once it is in the history. */
export const StateLine = ({ at, children }: StateLineProps) => (
	<ActivityEvent bullet={<StatusGlyph stage="ended" decorative />} time={at}>
		{children}
	</ActivityEvent>
);
