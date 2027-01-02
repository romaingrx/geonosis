import { Text } from "@geonosis/ui/components/text";
import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

/** Leads to the page of a version of a document. */
export type RenderVersionLink = (
	version: number,
	label: ReactNode,
) => ReactNode;

interface EarlierWordsProps {
	version: number;
	renderVersionLink: RenderVersionLink;
}

/** Says in which version the words of a comment were. */
export function EarlierWords({
	version,
	renderVersionLink,
}: EarlierWordsProps) {
	const { t } = useLingui();
	const link = renderVersionLink(
		version,
		<span className="underline">{t`version ${version}`}</span>,
	);
	return (
		<Text as="p" size="caption" tone="muted">
			<Trans>These words were in {link}.</Trans>
		</Text>
	);
}
