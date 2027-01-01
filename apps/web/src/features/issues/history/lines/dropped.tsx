import { ActivityNote } from "@geonosis/ui/components/activity";
import { MarkdownView } from "@geonosis/ui/components/markdown";
import { Trans } from "@lingui/react/macro";
import { AuthorBullet } from "./author-bullet";
import type { LineProps } from "./line";
import { StateName } from "./state-name";

export function DroppedLine({ author, at, by, change }: LineProps<"dropped">) {
	const from = <StateName state={change.from} />;
	const to = <StateName state="closed" />;
	return (
		<ActivityNote
			bullet={<AuthorBullet name={by.name} />}
			time={at}
			header={
				<Trans>
					{author} closed the issue without a change: {from} → {to}
				</Trans>
			}
		>
			<MarkdownView source={change.reason} />
		</ActivityNote>
	);
}
