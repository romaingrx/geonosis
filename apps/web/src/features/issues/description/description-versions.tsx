import type { Description } from "@geonosis/logic/issues";
import { useLingui } from "@lingui/react/macro";
import { VersionsList } from "../../documents/embeds";
import { DescriptionVersionLink } from "./description-version-link";

interface DescriptionVersionsProps {
	issue: number;
	description: Description;
}

export function DescriptionVersions({
	issue,
	description: { document, number },
}: DescriptionVersionsProps) {
	const { t } = useLingui();
	// The first version is empty, and nobody wrote it.
	if (number === 1) return null;
	return (
		<VersionsList
			document={document}
			title={t`Versions of the description`}
			renderLink={(version, label) => (
				<DescriptionVersionLink issue={issue} version={version}>
					{label}
				</DescriptionVersionLink>
			)}
		/>
	);
}
