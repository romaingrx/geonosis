import { StatusDot } from "@geonosis/ui/components/status";
import { Text } from "@geonosis/ui/components/text";
import { Trans } from "@lingui/react/macro";

/** After the title of a record that waits for the person. */
export const WaitsForYou = () => (
	<span className="inline-flex items-center gap-1.5">
		<StatusDot tone="accent" decorative />
		<Text as="span" size="caption" tone="muted">
			<Trans>Waits for you</Trans>
		</Text>
	</span>
);
