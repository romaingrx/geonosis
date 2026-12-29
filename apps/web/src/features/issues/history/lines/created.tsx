import { ActivityEvent } from "@geonosis/ui/components/activity";
import { CreateIcon } from "@geonosis/ui/icons";
import { Trans } from "@lingui/react/macro";
import { IconBullet } from "./icon-bullet";
import type { LineProps } from "./line";

export function CreatedLine({ author, at }: LineProps<"created">) {
	return (
		<ActivityEvent bullet={<IconBullet icon={CreateIcon} />} time={at}>
			<Trans>{author} created the issue</Trans>
		</ActivityEvent>
	);
}
