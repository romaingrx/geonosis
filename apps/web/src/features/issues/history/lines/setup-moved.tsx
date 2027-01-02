import { ActivityEvent } from "@geonosis/ui/components/activity";
import { Trans } from "@lingui/react/macro";
import { AuthorBullet } from "./author-bullet";
import type { LineProps } from "./line";

export function SetupMovedLine({
	author,
	at,
	by,
	change: { from, to },
}: LineProps<"setup_moved">) {
	return (
		<ActivityEvent bullet={<AuthorBullet name={by.name} />} time={at}>
			<Trans>
				{author} changed the setup of the agents: version {from} → version {to}
			</Trans>
		</ActivityEvent>
	);
}
