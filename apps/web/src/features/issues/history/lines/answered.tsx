import { codeOf } from "@geonosis/logic/issues";
import { ActivityNote } from "@geonosis/ui/components/activity";
import { InlineMarkdown, MarkdownView } from "@geonosis/ui/components/markdown";
import { Trans, useLingui } from "@lingui/react/macro";
import { useOptionLabel } from "../../answers/use-option-label";
import { PartList } from "../../code/part-list";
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
	const decision = decisions.find(({ id }) => id === change.decision);
	const hasBody =
		change.reason !== null || (decision && codeOf(decision.subject).length > 0);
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
					{decision ? <PartList decision={decision} /> : null}
				</div>
			) : null}
		</ActivityNote>
	);
}
