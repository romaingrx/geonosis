import {
	type VersionInfo,
	versionsQueryOptions,
} from "@geonosis/logic/documents";
import { ShowMoreButton, useShowMore } from "@geonosis/ui/components/show-more";
import { Time } from "@geonosis/ui/components/timezone";
import { textVariants } from "@geonosis/ui/lib/typography";
import { MetaRow } from "@geonosis/ui/patterns/meta-row";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { useSuspenseQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useApiClient } from "../../use-api-client";

const FIRST = 5;

interface VersionsListProps {
	document: string;
	/** Each kind of document has an address of its own. */
	renderLink: (number: number, label: string) => ReactNode;
}

/** Every version of a document, from new to old. */
export function VersionsList({ document, renderLink }: VersionsListProps) {
	const { t } = useLingui();
	const { data } = useSuspenseQuery(
		versionsQueryOptions(useApiClient(), document),
	);
	const { shown, hidden, expanded, toggle } = useShowMore(data.items, FIRST);
	const title = t`Versions`;
	return (
		<Section title={title} size="label">
			<ul aria-label={title} className="flex flex-col gap-2">
				{shown.map((version) => (
					<li key={version.number} className={textVariants()}>
						{renderLink(version.number, t`Version ${version.number}`)}
						<VersionMeta version={version} />
					</li>
				))}
			</ul>
			{hidden === 0 ? null : (
				<ShowMoreButton expanded={expanded} onToggle={toggle}>
					{expanded ? t`Show fewer versions` : t`Show all versions`}
				</ShowMoreButton>
			)}
		</Section>
	);
}

/** Who saved it, and when. */
export function VersionMeta({ version: { by, at } }: { version: VersionInfo }) {
	return (
		<MetaRow>
			<span className="truncate">{by}</span>
			<Time date={at} format="compact" />
		</MetaRow>
	);
}
