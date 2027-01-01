import type { Decision, DecisionAnswer } from "@geonosis/logic/issues";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { Time } from "@geonosis/ui/components/timezone";
import { textVariants } from "@geonosis/ui/lib/typography";
import { Trans } from "@lingui/react/macro";
import { useReasonText } from "../use-reason-text";
import { answererName } from "./answerer-name";

/** The answers about the goal, from new to old. The activity of an issue does not hold them, because a goal can have several issues. */
export function GoalAnswers({
	decisions,
}: {
	decisions: ReadonlyArray<Decision>;
}) {
	const asked = decisions.filter(({ subject }) => subject.kind === "goal");
	const newest = asked.at(-1)?.version;
	return asked
		.toReversed()
		.map(({ id, version, state }) =>
			state.kind === "answered" ? (
				<GoalAnswer
					key={id}
					answer={state.answer}
					isEarlier={version !== newest}
				/>
			) : null,
		);
}

interface GoalAnswerProps {
	answer: DecisionAnswer;
	/** Whether the goal was asked about again since, with another meaning. */
	isEarlier: boolean;
}

function GoalAnswer({
	answer: { option, reason, by, at },
	isEarlier,
}: GoalAnswerProps) {
	const reasonText = useReasonText();
	const name = answererName(by);
	const goal = isEarlier ? (
		<Trans>an earlier version of this goal</Trans>
	) : (
		<Trans>this goal</Trans>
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
