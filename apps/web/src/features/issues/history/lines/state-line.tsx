import { ActivityEvent } from "@geonosis/ui/components/activity";
import { MoveIcon } from "@geonosis/ui/icons";
import type { ReactNode } from "react";
import { IconBullet } from "./icon-bullet";

interface StateLineProps {
	at: string;
	children: ReactNode;
}

/** A move of the issue, forward or back. */
export const StateLine = ({ at, children }: StateLineProps) => (
	<ActivityEvent bullet={<IconBullet icon={MoveIcon} />} time={at}>
		{children}
	</ActivityEvent>
);
