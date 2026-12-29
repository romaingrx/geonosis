import { ActivityNote } from "@geonosis/ui/components/activity";
import { Trans, useLingui } from "@lingui/react/macro";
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
	const { topic } = change;
	const option = <strong>{change.option}</strong>;
	const approval = topic === "question" ? null : i18n._(APPROVALS[topic]);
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
			{change.reason}
		</ActivityNote>
	);
}
