import type { ChangeDetails } from "@geonosis/logic/issues";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { ChevronRightIcon } from "@geonosis/ui/icons";
import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Skeleton } from "@geonosis/ui/skeleton";
import { Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { GoalAnswers } from "./goal-answers";

interface IssueGoalProps {
	number: number;
	/** Undefined until it is loaded. */
	change: ChangeDetails | undefined;
	isLoading: boolean;
}

/** What the issue is for, and who agreed to it. */
export function IssueGoal({ number, change, isLoading }: IssueGoalProps) {
	const goal = change?.goal;
	return (
		<div className="flex flex-col gap-2">
			<Link
				to="/goals/$number"
				params={{ number }}
				className={cn(
					textVariants(),
					"flex min-h-10 min-w-0 items-center gap-2.5 rounded-lg border px-3.5 py-2 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
				)}
			>
				<span className="shrink-0 text-muted-foreground">
					<Trans>Goal {number}</Trans>
				</span>{" "}
				<span className="min-w-0 flex-1 truncate">
					{goal ? (
						<InlineMarkdown source={goal.text.outcome} />
					) : isLoading ? (
						<Skeleton className="h-4 w-64 max-w-full" />
					) : null}
				</span>
				<ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
			</Link>
			{change?.goal ? (
				<GoalAnswers goal={change.goal} decisions={change.decisions} />
			) : null}
		</div>
	);
}
