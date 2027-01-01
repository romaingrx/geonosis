import { ActivityNote } from "@geonosis/ui/components/activity";
import { Trans, useLingui } from "@lingui/react/macro";
import { useReasonText } from "../../use-reason-text";
import { APPROVALS } from "../labels";
import { AuthorBullet } from "./author-bullet";
import type { LineProps } from "./line";

export function AnsweredLine({
	author,
	at,
	by,
	change,
}: LineProps<"answered">) {
	const { i18n } = useLingui();
	const reasonText = useReasonText();
	const { topic } = change;
	const option = <strong>{change.option}</strong>;
	const label = APPROVALS[topic];
	const approval = label === null ? null : i18n._(label);
	return (
		<ActivityNote
			bullet={<AuthorBullet name={by.name} />}
			time={at}
			header={
				approval === null ? (
					<Trans>
						{author} answered {option}: {change.question}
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
			{reasonText(change.reason)}
		</ActivityNote>
	);
}
