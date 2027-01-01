import { ActivityEvent } from "@geonosis/ui/components/activity";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { HelpIcon } from "@geonosis/ui/icons";
import { Trans } from "@lingui/react/macro";
import { IconBullet } from "./icon-bullet";
import type { LineProps } from "./line";

export function QuestionReassignedLine({
	author,
	at,
	change,
}: LineProps<"question_reassigned">) {
	const from = <strong>{change.from}</strong>;
	const to = <strong>{change.to}</strong>;
	const question = <InlineMarkdown source={change.question} />;
	return (
		<ActivityEvent bullet={<IconBullet icon={HelpIcon} />} time={at}>
			<Trans>
				{author} passed a question on: {from} → {to}: {question}
			</Trans>
		</ActivityEvent>
	);
}
