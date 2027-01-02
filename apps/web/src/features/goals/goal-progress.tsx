import type { GoalSummary } from "@geonosis/logic/goals";
import { StatusGlyph } from "@geonosis/ui/components/status";

/** How many issues of a goal are closed. Text beside it says the same. */
export function GoalProgress({
	goal: { issues, closed },
}: {
	goal: Pick<GoalSummary, "issues" | "closed">;
}) {
	if (issues === 0) return <StatusGlyph stage="pending" decorative />;
	if (issues === closed) return <StatusGlyph stage="ended" decorative />;
	return <StatusGlyph stage="active" progress={closed / issues} decorative />;
}
