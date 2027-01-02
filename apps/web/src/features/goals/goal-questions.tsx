import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { StatusDot } from "@geonosis/ui/components/status";
import {
	PropertyGroup,
	PropertyRow,
} from "@geonosis/ui/patterns/property-group";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { useWaiting } from "../../components/use-waiting";

/** The questions about a goal and its issues. Each leads to the page that asks it. */
export function GoalQuestions({ goal }: { goal: number }) {
	const { t } = useLingui();
	const questions = useWaiting().ofGoal(goal);
	if (questions.length === 0) return null;
	return (
		<PropertyGroup title={t`Waits for you`}>
			{questions.map(({ id, question, issue }) => (
				<PropertyRow
					key={id}
					icon={<StatusDot tone="accent" decorative />}
					end={`#${issue.number}`}
				>
					<Link
						to="/issues/$number"
						params={{ number: issue.number }}
						className="hover:underline"
					>
						<InlineMarkdown source={question} />
					</Link>
				</PropertyRow>
			))}
		</PropertyGroup>
	);
}
