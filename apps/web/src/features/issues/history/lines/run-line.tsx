import { ActivityEvent, ActivityFold } from "@geonosis/ui/components/activity";
import { StatusGlyph, type StatusStage } from "@geonosis/ui/components/status";
import type { ReactNode } from "react";

interface RunLineProps {
	stage: StatusStage;
	at: string;
	steps: ReactNode;
	children: ReactNode;
}

/** A step of a run, which opens on the steps before it. */
export function RunLine({ stage, at, steps, children }: RunLineProps) {
	const bullet = <StatusGlyph stage={stage} decorative />;
	if (steps === null) {
		return (
			<ActivityEvent bullet={bullet} time={at}>
				{children}
			</ActivityEvent>
		);
	}
	return (
		<ActivityFold bullet={bullet} time={at} summary={children}>
			{steps}
		</ActivityFold>
	);
}
