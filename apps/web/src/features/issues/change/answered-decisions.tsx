import type {
	Answerer,
	Decision,
	DecisionAnswer,
	DecisionSubject,
} from "@geonosis/logic/issues";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { Time } from "@geonosis/ui/components/timezone";
import { useLingui } from "@lingui/react/macro";
import { FactList, FactRow } from "../../../components/fact-list";
import { useReasonText } from "../use-reason-text";
import { CodeLinks } from "./code-links";
import { useOptionLabel } from "./use-option-label";

export function AnsweredDecisions({
	decisions,
}: {
	decisions: ReadonlyArray<Decision>;
}) {
	const { t } = useLingui();
	const answered = decisions.flatMap(({ id, subject, question, state }) =>
		state.kind === "answered"
			? [{ id, subject, question, answer: state.answer }]
			: [],
	);
	if (answered.length === 0) return null;
	return (
		<FactList label={t`Decisions`}>
			{answered.toReversed().map(({ id, ...decision }) => (
				<AnsweredDecision key={id} {...decision} />
			))}
		</FactList>
	);
}

interface AnsweredDecisionProps {
	subject: DecisionSubject;
	question: string;
	answer: DecisionAnswer;
}

function AnsweredDecision({
	subject,
	question,
	answer: { option, reason, by, at },
}: AnsweredDecisionProps) {
	const optionLabel = useOptionLabel();
	const reasonText = useReasonText();
	return (
		<FactRow
			mark={
				<StatusGlyph
					stage={option === "no" ? "cancelled" : "done"}
					decorative
				/>
			}
			detail={
				<>
					{optionLabel(option)}
					{reason === null ? null : (
						<>
							: <InlineMarkdown source={reasonText(reason)} />
						</>
					)}
					<CodeLinks subject={subject} />
				</>
			}
			meta={
				<>
					{answererName(by)}, <Time date={at} format="compact" />
				</>
			}
		>
			<InlineMarkdown source={question} />
		</FactRow>
	);
}

function answererName(by: Answerer): string {
	switch (by.kind) {
		case "person":
		case "geo":
			return by.login;
		case "run":
		case "core":
			return "Geonosis";
	}
}
