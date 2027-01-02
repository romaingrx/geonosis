import {
	type Sitting,
	sittingsOf,
	type VersionInfo,
	versionsQueryOptions,
} from "@geonosis/logic/documents";
import { toDisplayableError } from "@geonosis/logic/errors";
import { ShowMoreButton, useShowMore } from "@geonosis/ui/components/show-more";
import { Time } from "@geonosis/ui/components/timezone";
import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { MetaRow } from "@geonosis/ui/patterns/meta-row";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { Section } from "@geonosis/ui/patterns/section";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useApiClient } from "../../use-api-client";

const FIRST = 5;

interface VersionsListProps {
	document: string;
	/** Says whose versions these are, on a page that shows more than the document. */
	title?: string;
	/** The number of the version that a window shows. */
	selected?: number;
	/** Each kind of document has an address of its own. */
	renderLink: (number: number, label: string) => ReactNode;
}

/** Every version of a document, from new to old. */
export function VersionsList({
	document,
	title: ownTitle,
	selected,
	renderLink,
}: VersionsListProps) {
	const { t } = useLingui();
	const { data, error, refetch } = useQuery(
		versionsQueryOptions(useApiClient(), document),
	);
	const sittings = sittingsOf(data?.items ?? []);
	const { shown, hidden, expanded, toggle } = useShowMore(sittings, FIRST);
	const title = ownTitle ?? t`Versions`;
	if (data === undefined && error === null) return null;
	return (
		<Section title={title} size="label" tone="muted">
			{data === undefined ? (
				<QueryError
					error={toDisplayableError(error)}
					onRetry={() => void refetch()}
				/>
			) : (
				<ul aria-label={title} className="flex flex-col gap-0.5">
					{shown.map((sitting) => (
						<SittingItem
							// The newest version changes while somebody writes.
							key={sitting.at(-1)?.number}
							sitting={sitting}
							selected={selected}
							renderLink={renderLink}
						/>
					))}
				</ul>
			)}
			{hidden === 0 && !expanded ? null : (
				<ShowMoreButton expanded={expanded} onToggle={toggle}>
					{expanded ? t`Show fewer versions` : t`Show all versions`}
				</ShowMoreButton>
			)}
		</Section>
	);
}

interface SittingItemProps extends Pick<
	VersionsListProps,
	"renderLink" | "selected"
> {
	sitting: Sitting;
}

/** One line, which opens to every save of the sitting. */
function SittingItem({ sitting, selected, renderLink }: SittingItemProps) {
	const { t } = useLingui();
	const [newest, ...earlier] = sitting;
	const { shown, hidden, expanded, toggle } = useShowMore(earlier, 0);
	const line = (version: VersionInfo) => (
		<div
			className={cn(
				"-mx-2 rounded-md px-2 py-1",
				version.number === selected && "bg-accent",
			)}
		>
			{renderLink(version.number, t`Version ${version.number}`)}
			<VersionMeta version={version} />
		</div>
	);
	return (
		<li className={textVariants()}>
			{line(newest)}
			{earlier.length === 0 ? null : (
				<ShowMoreButton expanded={expanded} onToggle={toggle}>
					{expanded ? (
						<Trans>Show only the last save</Trans>
					) : (
						<Plural
							value={hidden}
							one="Show # earlier save"
							other="Show # earlier saves"
						/>
					)}
				</ShowMoreButton>
			)}
			{expanded ? (
				<ul className="ml-1 flex flex-col gap-0.5 border-l pl-3">
					{shown.map((version) => (
						<li key={version.number}>{line(version)}</li>
					))}
				</ul>
			) : null}
		</li>
	);
}

/** Who saved it, and when. */
function VersionMeta({ version: { by, at } }: { version: VersionInfo }) {
	return (
		<MetaRow>
			<span className="truncate">{by}</span>
			<Time date={at} format="compact" />
		</MetaRow>
	);
}
