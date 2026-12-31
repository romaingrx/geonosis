import type { Answerer, DecisionAnswer } from "@geonosis/logic/issues";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { Time } from "@geonosis/ui/components/timezone";
import { FactRow } from "../../../components/fact-list";
import { useOptionLabel } from "./use-option-label";

interface AnsweredDecisionProps {
	question: string;
	answer: DecisionAnswer;
}

export function AnsweredDecision({
	question,
	answer: { option, reason, by, at },
}: AnsweredDecisionProps) {
	const optionLabel = useOptionLabel();
	return (
		<FactRow
			mark={
				<StatusGlyph
					stage={option === "no" ? "cancelled" : "done"}
					decorative
				/>
			}
			detail={`${optionLabel(option)}: ${reason}`}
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
