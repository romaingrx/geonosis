import { gitHubUrl, type PartDifference } from "@geonosis/logic/issues";
import { ExternalLink } from "@geonosis/ui/components/external-link";
import { Trans } from "@lingui/react/macro";

/** Opens the same difference on GitHub. */
export function SourceLink({ difference }: { difference: PartDifference }) {
	return (
		<ExternalLink href={gitHubUrl(difference)}>
			<Trans>Open on GitHub</Trans>
		</ExternalLink>
	);
}
