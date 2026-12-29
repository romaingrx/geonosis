import { ActivityEvent } from "@geonosis/ui/components/activity";
import { Trans } from "@lingui/react/macro";
import { AuthorBullet } from "./author-bullet";
import type { LineProps } from "./line";

export function ReassignedLine({
	author,
	at,
	change,
}: LineProps<"reassigned">) {
	const from = <strong>{change.from}</strong>;
	const to = <strong>{change.to}</strong>;
	return (
		<ActivityEvent bullet={<AuthorBullet name={change.to} />} time={at}>
			<Trans>
				{author} changed the owner: {from} → {to}
			</Trans>
		</ActivityEvent>
	);
}
