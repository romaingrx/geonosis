import { ActivityEvent } from "@geonosis/ui/components/activity";
import { InfoIcon } from "@geonosis/ui/icons";
import { Trans, useLingui } from "@lingui/react/macro";
import { SETBACKS } from "../labels";
import { IconBullet } from "./icon-bullet";
import type { LineProps } from "./line";

export function SetBackLine({ at, change }: LineProps<"set_back">) {
	const { i18n } = useLingui();
	const reason = i18n._(SETBACKS[change.because.kind]);
	return (
		<ActivityEvent bullet={<IconBullet icon={InfoIcon} />} time={at}>
			<Trans>Reason: {reason}</Trans>
		</ActivityEvent>
	);
}
