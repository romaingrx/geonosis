import { ActivityEvent } from "@geonosis/ui/components/activity";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { HelpIcon } from "@geonosis/ui/icons";
import { Trans, useLingui } from "@lingui/react/macro";
import { APPROVALS } from "../labels";
import { IconBullet } from "./icon-bullet";
import type { LineProps } from "./line";

export function AskedLine({ author, at, change }: LineProps<"asked">) {
	const { i18n } = useLingui();
	const { topic } = change;
	const question = <InlineMarkdown source={change.question} />;
	const person = <strong>{change.person}</strong>;
	const label = APPROVALS[topic];
	const approval = label === null ? null : i18n._(label);
	return (
		<ActivityEvent bullet={<IconBullet icon={HelpIcon} />} time={at}>
			{approval === null ? (
				<Trans>
					{author} asked {person}: {question}
				</Trans>
			) : (
				<Trans>
					{author} asked {person} to approve {approval}
				</Trans>
			)}
		</ActivityEvent>
	);
}
