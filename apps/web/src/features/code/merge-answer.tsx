import type { Client } from "@geonosis/api/client";
import type { Decision } from "@geonosis/logic/issues";
import { Button } from "@geonosis/ui/button";
import { Text } from "@geonosis/ui/components/text";
import { Popover, PopoverContent, PopoverTrigger } from "@geonosis/ui/popover";
import { Trans } from "@lingui/react/macro";
import { AnswerForm } from "../issues/change/answer-form";
import { answererName } from "../issues/change/answerer-name";
import { useDrafts } from "../issues/change/drafts";
import { useOptionLabel } from "../issues/change/use-option-label";

interface MergeAnswerProps {
	client: Client;
	issue: number;
	/** The question that names the code on this page. */
	decision: Decision;
}

/** Lets a person answer where they read the code, or says what was answered. */
export function MergeAnswer({ client, issue, decision }: MergeAnswerProps) {
	const { draftOf, keep, drop } = useDrafts(issue);
	const optionLabel = useOptionLabel();
	if (decision.state.kind === "answered") {
		const { by, option } = decision.state.answer;
		const name = answererName(by);
		const answer = optionLabel(option);
		return (
			<Text as="span" tone="muted">
				<Trans>
					{name} answered {answer}
				</Trans>
			</Text>
		);
	}
	return (
		<Popover>
			<PopoverTrigger render={<Button />}>
				<Trans>Answer</Trans>
			</PopoverTrigger>
			<PopoverContent
				align="end"
				className="flex w-96 max-w-[90vw] flex-col gap-3"
			>
				<Text as="p" weight="medium">
					{decision.question}
				</Text>
				<AnswerForm
					client={client}
					issue={issue}
					decision={decision}
					draft={draftOf(decision.id)}
					// This question names the code on the page, so there is no other one in mind.
					isReplacement={false}
					onKeep={(reason) => keep(decision, reason)}
					onDrop={() => drop(decision)}
				/>
			</PopoverContent>
		</Popover>
	);
}
