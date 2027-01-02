import { inlineLinkClass } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

interface DescriptionVersionLinkProps {
	issue: number;
	version: number;
	children: ReactNode;
}

export function DescriptionVersionLink({
	issue,
	version,
	children,
}: DescriptionVersionLinkProps) {
	return (
		<Link
			to="/issues/$number/description/versions/$version"
			params={{ number: issue, version }}
			className={cn(inlineLinkClass, "touch-hit-area relative")}
		>
			{children}
		</Link>
	);
}
