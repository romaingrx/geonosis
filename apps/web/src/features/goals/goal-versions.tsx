import type { Goal } from "@geonosis/logic/goals";
import { inlineLinkClass } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { VersionsList } from "../documents/embeds";

export function GoalVersions({ goal: { number, document } }: { goal: Goal }) {
	return (
		<VersionsList
			document={document}
			renderLink={(version, label) => (
				<Link
					to="/goals/$number/versions/$version"
					params={{ number, version }}
					className={cn(inlineLinkClass, "touch-hit-area relative")}
				>
					{label}
				</Link>
			)}
		/>
	);
}
