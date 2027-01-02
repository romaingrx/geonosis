import type { Run } from "@geonosis/logic/issues";
import { inlineLinkClass } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

interface LiveCodeLinkProps {
	issue: number;
	run: Run;
	children: ReactNode;
}

/** Leads to what a build changed. */
export function LiveCodeLink({ issue, run, children }: LiveCodeLinkProps) {
	return (
		<Link
			to="/issues/$number/runs/$run/code"
			params={{ number: issue, run: run.id }}
			className={cn(inlineLinkClass, "touch-hit-area relative text-foreground")}
		>
			{children}
		</Link>
	);
}
