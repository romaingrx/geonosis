import { ActivityNote } from "@geonosis/ui/components/activity";
import { InlineMarkdown, MarkdownView } from "@geonosis/ui/components/markdown";
import { Trans, useLingui } from "@lingui/react/macro";
import { CodeLinks } from "../../change/code-links";
import { codeOf } from "../../change/code-of";
import { useOptionLabel } from "../../change/use-option-label";
import { useReasonText } from "../../use-reason-text";
import { APPROVALS } from "../labels";
import { AuthorBullet } from "./author-bullet";
import type { LineProps } from "./line";

export function AnsweredLine({
	author,
	at,
	by,
	change,
	decisions,
}: LineProps<"answered">) {
	const { i18n } = useLingui();
	const optionLabel = useOptionLabel();
	const reasonText = useReasonText();
	const { topic } = change;
	const option = <strong>{optionLabel(change.option)}</strong>;
	const question = <InlineMarkdown source={change.question} />;
	const label = APPROVALS[topic];
	const approval = label === null ? null : i18n._(label);
	const subject = decisions.find(({ id }) => id === change.decision)?.subject;
	const hasBody =
		change.reason !== null || (subject && codeOf(subject).length > 0);
	return (
		<ActivityNote
			bullet={<AuthorBullet name={by.name} />}
			time={at}
			header={
				approval === null ? (
					<Trans>
						{author} answered {option}: {question}
					</Trans>
				) : change.option === "yes" ? (
					<Trans>
						{author} approved {approval}
					</Trans>
				) : (
					<Trans>
						{author} refused {approval}
					</Trans>
				)
			}
		>
			{hasBody ? (
				<div className="flex flex-col gap-2">
					{change.reason === null ? null : (
						<MarkdownView source={reasonText(change.reason)} />
					)}
					{subject ? <CodeLinks subject={subject} /> : null}
				</div>
			) : null}
		</ActivityNote>
	);
}
