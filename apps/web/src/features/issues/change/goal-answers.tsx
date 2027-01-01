import type { Goal } from "@geonosis/logic/goals";
import type { Decision, DecisionAnswer } from "@geonosis/logic/issues";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { Time } from "@geonosis/ui/components/timezone";
import { textVariants } from "@geonosis/ui/lib/typography";
import { Trans } from "@lingui/react/macro";
import { useReasonText } from "../use-reason-text";
import { answererName } from "./answerer-name";

interface GoalAnswersProps {
	goal: Goal;
	decisions: ReadonlyArray<Decision>;
}

/** The answers about the goal, from new to old. The activity of an issue does not hold them, because a goal can have several issues. */
export function GoalAnswers({ goal, decisions }: GoalAnswersProps) {
	return decisions
		.toReversed()
		.map(({ id, subject, version, state }) =>
			subject.kind === "goal" && state.kind === "answered" ? (
				<GoalAnswer
					key={id}
					answer={state.answer}
					isCurrent={version === goal.version}
				/>
			) : null,
		);
}

interface GoalAnswerProps {
	answer: DecisionAnswer;
	/** Whether the goal still means what was answered. */
	isCurrent: boolean;
}

function GoalAnswer({
	answer: { option, reason, by, at },
	isCurrent,
}: GoalAnswerProps) {
	const reasonText = useReasonText();
	const name = answererName(by);
	const goal = isCurrent ? (
		<Trans>this goal</Trans>
	) : (
		<Trans>another version of this goal</Trans>
	);
	const time = <Time date={at} format="compact" />;
	return (
		<p className={textVariants({ size: "caption", tone: "muted" })}>
			{option === "yes" ? (
				<Trans>
					{name} approved {goal}, {time}
				</Trans>
			) : (
				<Trans>
					{name} refused {goal}, {time}
				</Trans>
			)}
			{reason === null ? null : (
				<>
					: <InlineMarkdown source={reasonText(reason)} />
				</>
			)}
		</p>
	);
}
