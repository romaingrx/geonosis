import type { Content, Version } from "@geonosis/api/types";

export type DocumentKind = Content["kind"];

/** A version of a document of this kind. */
export interface VersionOf<TKind extends DocumentKind> extends Version {
	content: Extract<Content, { kind: TKind }>;
}

const isOf = <TKind extends DocumentKind>(
	version: Version,
	kind: TKind,
): version is VersionOf<TKind> => version.content.kind === kind;

/** A document never changes its kind, so another one is a mistake of the program. */
export function versionOf<TKind extends DocumentKind>(
	version: Version,
	kind: TKind,
): VersionOf<TKind> {
	if (isOf(version, kind)) return version;
	throw new Error(`a document is a ${version.content.kind}, not a ${kind}`);
}
