import type {
	Answerer,
	Decision,
	DecisionAnswer,
} from "@geonosis/logic/issues";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { Time } from "@geonosis/ui/components/timezone";
import { useLingui } from "@lingui/react/macro";
import { FactList, FactRow } from "../../../components/fact-list";
import { useReasonText } from "../use-reason-text";
import { useOptionLabel } from "./use-option-label";

export function AnsweredDecisions({
	decisions,
}: {
	decisions: ReadonlyArray<Decision>;
}) {
	const { t } = useLingui();
	const answered = decisions.flatMap(({ id, question, state }) =>
		state.kind === "answered" ? [{ id, question, answer: state.answer }] : [],
	);
	if (answered.length === 0) return null;
	return (
		<FactList label={t`Decisions`}>
			{answered.toReversed().map(({ id, question, answer }) => (
				<AnsweredDecision key={id} question={question} answer={answer} />
			))}
		</FactList>
	);
}

interface AnsweredDecisionProps {
	question: string;
	answer: DecisionAnswer;
}

function AnsweredDecision({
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
			detail={`${optionLabel(option)}: ${reasonText(reason)}`}
			meta={
				<>
					{answererName(by)}, <Time date={at} format="compact" />
				</>
			}
		>
			{question}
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
