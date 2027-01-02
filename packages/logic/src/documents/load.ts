import type { Client } from "@geonosis/api/client";
import type { QueryClient } from "@tanstack/react-query";
import { type DocumentKind, type VersionOf, versionOf } from "./content";
import { versionQueryOptions, versionsQueryOptions } from "./queries";

interface Wanted<TKind extends DocumentKind> {
	document: string;
	kind: TKind;
	number: number;
	/** The version to compare it with. */
	since: number | undefined;
}

/** A version, and the one to compare it with. */
export interface ReadVersions<TKind extends DocumentKind> {
	version: VersionOf<TKind>;
	other: VersionOf<TKind> | undefined;
}

/** What the page of a version shows. */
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
	const [version, other] = await Promise.all([
		read(number),
		since === undefined ? undefined : read(since),
		queryClient.query({
			...versionsQueryOptions(client, document),
			staleTime: "static",
		}),
	]);
	return { version, other };
}
