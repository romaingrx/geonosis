import type { Client } from "@geonosis/api/client";
import type { QueryClient } from "@tanstack/react-query";
import { type DocumentKind, type VersionOf, versionOf } from "./content";
import { versionQueryOptions, versionsQueryOptions } from "./queries";
import { versionBefore } from "./sittings";

interface Wanted<TKind extends DocumentKind> {
	document: string;
	kind: TKind;
	number: number;
	/** The version to compare it with, when it is not the one before it. */
	since: number | undefined;
}

/** A version, and the one that its changes start from. */
export interface ReadVersions<TKind extends DocumentKind> {
	version: VersionOf<TKind>;
	/** Undefined for the first one. */
	before: VersionOf<TKind> | undefined;
}

/** What the history of a document shows. */
export async function loadVersions<TKind extends DocumentKind>(
	client: Client,
	queryClient: QueryClient,
	{ document, kind, number, since }: Wanted<TKind>,
): Promise<ReadVersions<TKind>> {
	const read = async (wanted: number) =>
		versionOf(
			await queryClient.query(versionQueryOptions(client, document, wanted)),
			kind,
		);
	const beforeOf = async () => {
		const versions = await queryClient.query({
			...versionsQueryOptions(client, document),
			// A list from before this version was saved does not know it.
			staleTime: ({ state: { data } }) =>
				data?.items.some((version) => version.number === number) ? "static" : 0,
		});
		const start =
			since !== undefined && since !== number
				? since
				: versionBefore(versions.items, number);
		return start === undefined ? undefined : read(start);
	};
	const [version, before] = await Promise.all([read(number), beforeOf()]);
	// The changes go from old to new, whichever of both the address names first.
	return before && before.info.number > number
		? { version: before, before: version }
		: { version, before };
}
