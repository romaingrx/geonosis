import { inlineLinkClass } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

interface GoalVersionLinkProps {
	goal: number;
	version: number;
	children: ReactNode;
}

export function GoalVersionLink({
	goal,
	version,
	children,
}: GoalVersionLinkProps) {
	return (
		<Link
			to="/goals/$number/versions/$version"
			params={{ number: goal, version }}
			className={cn(inlineLinkClass, "touch-hit-area relative")}
		>
			{children}
		</Link>
	);
}
