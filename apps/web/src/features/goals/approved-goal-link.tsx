import type { Goal } from "@geonosis/logic/goals";
import { inlineLinkClass, textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

/** Leads to what changed since the newest version that got a yes. */
export function ApprovedGoalLink({ goal }: { goal: Goal }) {
	const [approved] = goal.approved;
	if (approved === undefined) return null;
	return (
		<Link
			to="/goals/$number/versions/$version"
			params={{ number: goal.number, version: goal.edit }}
			search={{ since: approved.edit }}
			className={cn(
				textVariants(),
				inlineLinkClass,
				"touch-hit-area relative underline",
			)}
		>
			<Trans>What changed since {goal.owner} said yes</Trans>
		</Link>
	);
}
